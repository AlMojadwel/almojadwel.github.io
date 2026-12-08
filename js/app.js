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
    originalImportSnapshot: null,
    isDemoMode: false,
    importBannerState: null,
    calBrushNonStudy: false,
    studentNames: {},
    studentLevels: {},
    selectedSeniorIds: [],
    selectedSpecialIds: [],
    specialStudentWeights: {},
    seniorStudentWeights: {},
    seniorLevelWeights: {},
    excludedLevelStudents: {},
    maskPriorityNames: false,
    genRunCounter: 0,
    lastManualEditDate: '',
    manualCourseSearch: '',
    manualUnschedOnly: false,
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
    visCompareOpen: false,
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

  function parseStudentIdTokens(raw) {
    if (!raw) return [];
    return String(raw).split(/[\s,;،]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function levelSortRank(label) {
    var s = String(label || '').trim().toLowerCase()
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    if (/(اعدادي|تحضيري|تمهيدي|prep|foundation|^0$)/.test(s)) return 0;
    if (/(الاول|اول|الاولي|اولي|first|level\s*1|year\s*1|\b1\b)/.test(s)) return 1;
    if (/(الثاني|ثاني|تاني|الثانيه|ثانيه|second|level\s*2|year\s*2|\b2\b)/.test(s)) return 2;
    if (/(الثالث|ثالث|تالت|الثالثه|ثالثه|third|level\s*3|year\s*3|\b3\b)/.test(s)) return 3;
    if (/(الرابع|رابع|الرابعه|رابعه|fourth|level\s*4|year\s*4|\b4\b)/.test(s)) return 4;
    if (/(الخامس|خامس|الخامسه|خامسه|fifth|level\s*5|year\s*5|\b5\b)/.test(s)) return 5;
    if (/(السادس|سادس|السادسه|سادسه|sixth|level\s*6|year\s*6|\b6\b)/.test(s)) return 6;
    if (/(السابع|سابع|seventh|level\s*7|year\s*7|\b7\b)/.test(s)) return 7;
    if (/(الثامن|ثامن|eighth|level\s*8|year\s*8|\b8\b)/.test(s)) return 8;
    if (/(امتياز|تخرج|خريج|intern|grad)/.test(s)) return 90;
    var m = s.match(/(\d+)/);
    if (m) return Number(m[1]);
    return 999;
  }

  function openLevelStudentsModal(lvl) {
    if (!lvl || !state.studentLevels || !state.registrations) return;
    var allList = Object.keys(state.studentLevels).filter(function (sid) {
      return state.registrations[sid] && String(state.studentLevels[sid] || '').trim() === lvl;
    }).sort();
    if (!state.excludedLevelStudents) state.excludedLevelStudents = {};
    if (!state.excludedLevelStudents[lvl]) state.excludedLevelStudents[lvl] = {};
    var showNames = hasImportedStudentNames() && !state.maskPriorityNames;

    function buildRowsHtml(filterQ) {
      var q = String(filterQ || '').trim().toLowerCase();
      var exMap = state.excludedLevelStudents[lvl] || {};
      var matched = allList.filter(function (sid) {
        if (!q) return true;
        var nm = showNames ? String(getRawStudentName(sid) || '').toLowerCase() : '';
        return sid.toLowerCase().indexOf(q) >= 0 || (nm && nm.indexOf(q) >= 0);
      });
      if (!matched.length) {
        return '<tr><td colspan="' + (showNames ? 4 : 3) + '" class="muted" style="text-align:center;">' + escapeHtml(tr('لا يوجد طالب مطابق في هذا المستوى.', 'No matching student in this level.')) + '</td></tr>';
      }
      return matched.map(function (sid, idx) {
        var nm = showNames ? getRawStudentName(sid) : '';
        var included = !exMap[sid];
        return '<tr style="' + (included ? '' : 'opacity:0.55;') + '">' +
          '<td style="width:42px;text-align:center;"><input type="checkbox" class="lvl-stud-chk" data-lvl-sid="' + escapeHtml(sid) + '"' + (included ? ' checked' : '') + '></td>' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><b>' + escapeHtml(sid) + '</b></td>' +
          (showNames ? ('<td>' + escapeHtml(nm || '—') + '</td>') : '') +
        '</tr>';
      }).join('');
    }

    function updateModalCount() {
      var exMap = state.excludedLevelStudents[lvl] || {};
      var exCnt = allList.filter(function (sid) { return !!exMap[sid]; }).length;
      var incCnt = allList.length - exCnt;
      var cntEl = $('lvlModalCountBadge');
      if (cntEl) {
        cntEl.textContent = exCnt > 0
          ? tr('مشمول بالمراعاة: ' + incCnt + ' من ' + allList.length + ' (مستبعد: ' + exCnt + ')', 'Included: ' + incCnt + ' / ' + allList.length + ' (Excluded: ' + exCnt + ')')
          : tr('جميع طلاب المستوى مشمولون (' + allList.length + ')', 'All level students included (' + allList.length + ')');
      }
    }

    var bodyHtml =
      '<div class="flex-between" style="gap:8px;margin-bottom:10px;flex-wrap:wrap;">' +
        '<div><b>' + escapeHtml(tr('المستوى:', 'Level:')) + '</b> ' + escapeHtml(lvl) + ' · <span id="lvlModalCountBadge" class="badge badge-blue"></span></div>' +
        '<div class="btn-row" style="gap:6px;">' +
          '<button type="button" id="lvlModalAllBtn" class="btn-subtle" style="padding:4px 9px;font-size:12px;">' + tr('تحديد الكل', 'Include All') + '</button>' +
          '<button type="button" id="lvlModalNoneBtn" class="btn-subtle" style="padding:4px 9px;font-size:12px;">' + tr('استبعاد الكل', 'Exclude All') + '</button>' +
        '</div>' +
      '</div>' +
      '<input type="text" id="lvlModalSearch" placeholder="' + escapeHtml(tr('🔍 ابحث بكود الطالب أو اسمه للتأكد من وجوده أو استبعاده...', '🔍 Search by student ID or name to verify or exclude...')) + '" style="width:100%;margin-bottom:10px;" autocomplete="off">' +
      '<small class="field-hint" style="display:block;margin-bottom:8px;">' + escapeHtml(tr('إزالة علامة الصح تستبعد الطالب من مراعاة هذا المستوى فقط (ويظل بوزن 1× ما لم يُضف في قائمة أخرى).', 'Unchecking excludes the student from this level priority (stays at 1× unless listed elsewhere).')) + '</small>' +
      '<div style="max-height:360px;overflow-y:auto;"><table><thead><tr><th style="width:42px;text-align:center;">✓</th><th>#</th><th>' + tr('كود الطالب', 'Student ID') + '</th>' + (showNames ? ('<th>' + tr('الاسم', 'Name') + '</th>') : '') + '</tr></thead><tbody id="lvlModalTbody"></tbody></table></div>';

    openInfoListModal(tr('طلاب المستوى: ', 'Level Students: ') + lvl, bodyHtml);

    function wireTbody() {
      var tb = $('lvlModalTbody');
      if (!tb) return;
      tb.innerHTML = buildRowsHtml($('lvlModalSearch') ? $('lvlModalSearch').value : '');
      tb.querySelectorAll('.lvl-stud-chk').forEach(function (chk) {
        chk.onchange = function () {
          var sid = chk.getAttribute('data-lvl-sid');
          if (chk.checked) delete state.excludedLevelStudents[lvl][sid];
          else state.excludedLevelStudents[lvl][sid] = true;
          if (chk.closest('tr')) chk.closest('tr').style.opacity = chk.checked ? '1' : '0.55';
          updateModalCount();
          populateSeniorLevelDropdown();
        };
      });
      updateModalCount();
    }

    wireTbody();
    if ($('lvlModalSearch')) {
      $('lvlModalSearch').oninput = wireTbody;
      setTimeout(function () { if ($('lvlModalSearch')) $('lvlModalSearch').focus(); }, 30);
    }
    if ($('lvlModalAllBtn')) {
      $('lvlModalAllBtn').onclick = function () {
        state.excludedLevelStudents[lvl] = {};
        wireTbody();
        populateSeniorLevelDropdown();
      };
    }
    if ($('lvlModalNoneBtn')) {
      $('lvlModalNoneBtn').onclick = function () {
        var m = {};
        allList.forEach(function (sid) { m[sid] = true; });
        state.excludedLevelStudents[lvl] = m;
        wireTbody();
        populateSeniorLevelDropdown();
      };
    }
  }

  function populateSeniorLevelDropdown() {
    var wrap = $('seniorLevelsWrap');
    if (!wrap) return;
    var lvlCounts = {};
    var regs = state.registrations || {};
    Object.keys(state.studentLevels || {}).forEach(function (sid) {
      if (!regs[sid]) return;
      var v = String(state.studentLevels[sid] || '').trim();
      if (v) lvlCounts[v] = (lvlCounts[v] || 0) + 1;
    });
    var sorted = Object.keys(lvlCounts).sort(function (a, b) {
      var ra = levelSortRank(a), rb = levelSortRank(b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b, 'ar', { numeric: true });
    });
    if (!sorted.length) {
      wrap.innerHTML = '<div class="muted" style="font-size:12.5px;">' + escapeHtml(tr('لا يوجد عمود «المستوى/الفرقة» في الملف الحالي (يمكنك إضافة طلاب الخريجين بالبحث أدناه).', 'No "Level/Year" column found in current file (you can still add students via search below).')) + '</div>';
      updatePrioritySummaryUI();
      return;
    }
    if (!state.seniorLevelWeights) state.seniorLevelWeights = {};
    if (!state.excludedLevelStudents) state.excludedLevelStudents = {};
    wrap.innerHTML = sorted.map(function (lv) {
      var w = Number(state.seniorLevelWeights[lv] || 0);
      var exMap = state.excludedLevelStudents[lv] || {};
      var exCnt = Object.keys(exMap).filter(function (sid) {
        return exMap[sid] && regs[sid] && String(state.studentLevels[sid] || '').trim() === lv;
      }).length;
      var totalCnt = lvlCounts[lv];
      var cntLabel = exCnt > 0
        ? ((totalCnt - exCnt) + '/' + totalCnt + ' ' + tr('طالبًا', 'students'))
        : (totalCnt + ' ' + tr('طالبًا', 'students'));
      return '<div class="lvl-prio-row' + (w >= 2 ? ' lvl-active' : '') + '">' +
        '<div class="lvl-prio-name">' + escapeHtml(lv) + ' <span class="lvl-prio-cnt">(' + escapeHtml(cntLabel) + ')</span></div>' +
        '<select class="lvl-prio-sel" data-lvl-w="' + escapeHtml(lv) + '">' +
          '<option value="0"' + (w < 2 ? ' selected' : '') + '>' + escapeHtml(tr('بدون (1×)', 'Off (1×)')) + '</option>' +
          '<option value="2"' + (w === 2 ? ' selected' : '') + '>2×</option>' +
          '<option value="3"' + (w === 3 ? ' selected' : '') + '>3×</option>' +
          '<option value="5"' + (w === 5 ? ' selected' : '') + '>5×</option>' +
        '</select>' +
        '<button type="button" class="btn-subtle lvl-prio-view" data-lvl-view="' + escapeHtml(lv) + '" title="' + escapeHtml(tr('عرض والبحث في طلاب هذا المستوى', 'View & search students in this level')) + '">👁️</button>' +
      '</div>';
    }).join('');
    wrap.querySelectorAll('[data-lvl-w]').forEach(function (sel) {
      sel.onchange = function () {
        var lv = sel.getAttribute('data-lvl-w');
        var val = Number(sel.value) || 0;
        if (val >= 2) state.seniorLevelWeights[lv] = val;
        else delete state.seniorLevelWeights[lv];
        if (sel.closest('.lvl-prio-row')) sel.closest('.lvl-prio-row').classList.toggle('lvl-active', val >= 2);
        updatePrioritySummaryUI();
      };
    });
    wrap.querySelectorAll('[data-lvl-view]').forEach(function (btn) {
      btn.onclick = function () {
        openLevelStudentsModal(btn.getAttribute('data-lvl-view'));
      };
    });
    updatePrioritySummaryUI();
  }

  function formatPriorityStudentLabel(sid) {
    if (state.maskPriorityNames) return sid;
    var nm = (state.studentNames && state.studentNames[sid] && state.showStudentNames) ? state.studentNames[sid] : '';
    return nm ? (nm + ' [' + sid + ']') : sid;
  }

  function renderPriorityChips(kind) {
    var wrap = $(kind === 'senior' ? 'seniorChipsWrap' : 'specialChipsWrap');
    if (!wrap) return;
    var arr = kind === 'senior' ? (state.selectedSeniorIds || []) : (state.selectedSpecialIds || []);
    if (!arr.length) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = arr.map(function (sid) {
      var wSelHtml = '';
      if (kind === 'special') {
        var customW = (state.specialStudentWeights && state.specialStudentWeights[sid]) ? String(state.specialStudentWeights[sid]) : '';
        wSelHtml = ' <select class="prio-chip-w" data-prio-w-kind="special" data-prio-w-sid="' + escapeHtml(sid) + '" title="' + escapeHtml(tr('تخصيص مستوى الأولوية لهذا الطالب', 'Customize priority weight for this student')) + '">' +
          '<option value=""' + (!customW ? ' selected' : '') + '>' + escapeHtml(tr('افتراضي', 'Default')) + '</option>' +
          '<option value="3"' + (customW === '3' ? ' selected' : '') + '>3×</option>' +
          '<option value="10"' + (customW === '10' ? ' selected' : '') + '>10×</option>' +
          '<option value="25"' + (customW === '25' ? ' selected' : '') + '>25×</option>' +
          '<option value="100"' + (customW === '100' ? ' selected' : '') + '>100×</option>' +
        '</select>';
      } else {
        var customSenW = (state.seniorStudentWeights && state.seniorStudentWeights[sid]) ? String(state.seniorStudentWeights[sid]) : '';
        wSelHtml = ' <select class="prio-chip-w" data-prio-w-kind="senior" data-prio-w-sid="' + escapeHtml(sid) + '" title="' + escapeHtml(tr('تخصيص وزن هذا الطالب (أو ترقيته لمستوى أعلى)', 'Customize weight for this student')) + '">' +
          '<option value=""' + (!customSenW ? ' selected' : '') + '>' + escapeHtml(tr('افتراضي', 'Default')) + '</option>' +
          '<option value="2"' + (customSenW === '2' ? ' selected' : '') + '>2×</option>' +
          '<option value="3"' + (customSenW === '3' ? ' selected' : '') + '>3×</option>' +
          '<option value="5"' + (customSenW === '5' ? ' selected' : '') + '>5×</option>' +
          '<option value="10"' + (customSenW === '10' ? ' selected' : '') + '>10×</option>' +
        '</select>';
      }
      return '<span class="prio-chip">' + escapeHtml(formatPriorityStudentLabel(sid)) + wSelHtml +
        ' <button type="button" class="prio-chip-rm" data-prio-rm="' + kind + '" data-sid="' + escapeHtml(sid) + '" title="' + escapeHtml(tr('إزالة', 'Remove')) + '">×</button></span>';
    }).join('');
    wrap.querySelectorAll('[data-prio-w-sid]').forEach(function (sel) {
      sel.onchange = function () {
        var sid = sel.getAttribute('data-prio-w-sid');
        var k = sel.getAttribute('data-prio-w-kind');
        var map = (k === 'senior') ? (state.seniorStudentWeights = state.seniorStudentWeights || {}) : (state.specialStudentWeights = state.specialStudentWeights || {});
        if (sel.value) map[sid] = Number(sel.value);
        else delete map[sid];
        updatePrioritySummaryUI();
      };
    });
    wrap.querySelectorAll('[data-prio-rm]').forEach(function (btn) {
      btn.onclick = function () {
        var k = btn.getAttribute('data-prio-rm');
        var idToRm = btn.getAttribute('data-sid');
        if (k === 'senior') {
          state.selectedSeniorIds = (state.selectedSeniorIds || []).filter(function (x) { return x !== idToRm; });
          if (state.seniorStudentWeights) delete state.seniorStudentWeights[idToRm];
        } else {
          state.selectedSpecialIds = (state.selectedSpecialIds || []).filter(function (x) { return x !== idToRm; });
          if (state.specialStudentWeights) delete state.specialStudentWeights[idToRm];
        }
        renderPriorityChips(k);
        updatePrioritySummaryUI();
      };
    });
  }

  function handlePrioritySearch(kind) {
    var inp = $(kind === 'senior' ? 'seniorSearchInput' : 'specialSearchInput');
    var resWrap = $(kind === 'senior' ? 'seniorSearchResults' : 'specialSearchResults');
    if (!inp || !resWrap) return;
    var q = String(inp.value || '').trim().toLowerCase();
    if (!q || !state.registrations) {
      resWrap.classList.add('hidden');
      resWrap.innerHTML = '';
      return;
    }
    var arr = kind === 'senior' ? (state.selectedSeniorIds || []) : (state.selectedSpecialIds || []);
    var selSet = new Set(arr);
    var matches = [];
    var allSids = Object.keys(state.registrations);
    for (var i = 0; i < allSids.length; i++) {
      var sid = allSids[i];
      if (selSet.has(sid)) continue;
      var nm = (state.studentNames && state.studentNames[sid]) ? String(state.studentNames[sid]) : '';
      var lvl = (state.studentLevels && state.studentLevels[sid]) ? String(state.studentLevels[sid]) : '';
      if (sid.toLowerCase().indexOf(q) >= 0 || (nm && nm.toLowerCase().indexOf(q) >= 0)) {
        matches.push({ sid: sid, nm: nm, lvl: lvl });
        if (matches.length >= 12) break;
      }
    }
    if (!matches.length) {
      resWrap.innerHTML = '<div class="prio-res-item muted">' + escapeHtml(tr('لا يوجد طالب مطابق في التسجيلات الحالية.', 'No matching student found in current registrations.')) + '</div>';
      resWrap.classList.remove('hidden');
      return;
    }
    resWrap.innerHTML = matches.map(function (m) {
      var disp = state.maskPriorityNames
        ? m.sid
        : ((m.nm && state.showStudentNames) ? (m.nm + ' [' + m.sid + ']') : (m.nm ? (m.sid + ' · ' + m.nm) : m.sid));
      var lvlTag = m.lvl ? (' <span class="muted" style="font-size:11px;">(' + escapeHtml(m.lvl) + ')</span>') : '';
      return '<div class="prio-res-item"><span>' + escapeHtml(disp) + lvlTag + '</span>' +
        '<button type="button" class="prio-add-btn" data-prio-add="' + kind + '" data-sid="' + escapeHtml(m.sid) + '">' + escapeHtml(tr('+ إضافة', '+ Add')) + '</button></div>';
    }).join('');
    resWrap.classList.remove('hidden');
    resWrap.querySelectorAll('[data-prio-add]').forEach(function (btn) {
      btn.onclick = function () {
        var k = btn.getAttribute('data-prio-add');
        var sidAdd = btn.getAttribute('data-sid');
        if (k === 'senior') {
          if (state.selectedSeniorIds.indexOf(sidAdd) < 0) state.selectedSeniorIds.push(sidAdd);
        } else {
          if (state.selectedSpecialIds.indexOf(sidAdd) < 0) state.selectedSpecialIds.push(sidAdd);
        }
        inp.value = '';
        resWrap.classList.add('hidden');
        resWrap.innerHTML = '';
        renderPriorityChips(k);
        updatePrioritySummaryUI();
      };
    });
  }

  function getActiveStudentWeights() {
    var regs = state.registrations;
    if (!regs || !Object.keys(regs).length) return null;
    var weights = {};

    var seniorEnabled = $('enableSeniorPriority') ? $('enableSeniorPriority').checked : true;
    var specialEnabled = $('enableSpecialPriority') ? $('enableSpecialPriority').checked : true;

    if (seniorEnabled) {
      var senWeight = $('seniorWeightSelect') ? Math.max(2, Math.min(10, Number($('seniorWeightSelect').value) || 2)) : 2;
      var lvlWeights = state.seniorLevelWeights || {};
      var exAll = state.excludedLevelStudents || {};
      if (state.studentLevels && Object.keys(lvlWeights).length) {
        Object.keys(state.studentLevels).forEach(function (sid) {
          if (!regs[sid]) return;
          var lv = String(state.studentLevels[sid] || '').trim();
          var lw = Number(lvlWeights[lv] || 0);
          if (lw >= 2 && !(exAll[lv] && exAll[lv][sid])) {
            weights[sid] = Math.max(weights[sid] || 1, Math.min(100, lw));
          }
        });
      }
      (state.selectedSeniorIds || []).forEach(function (sid) {
        if (regs[sid]) {
          var cSenW = (state.seniorStudentWeights && state.seniorStudentWeights[sid]) ? Number(state.seniorStudentWeights[sid]) : senWeight;
          weights[sid] = Math.max(weights[sid] || 1, Math.max(2, Math.min(100, cSenW || senWeight)));
        }
      });
      var senIds = parseStudentIdTokens($('seniorIdsInput') ? $('seniorIdsInput').value : '');
      senIds.forEach(function (sid) {
        if (regs[sid]) weights[sid] = Math.max(weights[sid] || 1, senWeight);
      });
    }

    if (specialEnabled) {
      var specWeight = $('specialWeightSelect') ? Math.max(2, Math.min(100, Number($('specialWeightSelect').value) || 10)) : 10;
      (state.selectedSpecialIds || []).forEach(function (sid) {
        if (regs[sid]) {
          var customW = (state.specialStudentWeights && state.specialStudentWeights[sid]) ? Number(state.specialStudentWeights[sid]) : specWeight;
          var effW = Math.max(2, Math.min(100, customW || specWeight));
          weights[sid] = Math.max(weights[sid] || 1, effW);
        }
      });
      var specIds = parseStudentIdTokens($('specialIdsInput') ? $('specialIdsInput').value : '');
      specIds.forEach(function (sid) {
        if (regs[sid]) weights[sid] = Math.max(weights[sid] || 1, specWeight);
      });
    }

    return Object.keys(weights).length > 0 ? weights : null;
  }

  function updateGenAccordionBadges() {
    if ($('accPoliciesBadge')) {
      var c3Map = {
        hard: tr('منع 3 متتالي', 'No 3-consec'),
        soft: tr('3 متتالي مرن', 'Soft 3-consec'),
        off: tr('3 متتالي مفتوح', '3-consec off')
      };
      var c3Txt = c3Map[$('consec3Mode') ? $('consec3Mode').value : 'hard'] || '';
      var fOn = $('fairnessMulti') ? $('fairnessMulti').checked : true;
      var fTxt = !fOn ? tr('عدالة مطفأة', 'Fairness off') : (($('fairnessMode') && $('fairnessMode').value === 'progressive') ? tr('عدالة تصاعدية', 'Progressive') : tr('عدالة عادية', 'Standard'));
      var tpTxt = ($('twoPeriodMode') && $('twoPeriodMode').checked) ? tr('فترتان', '2 Periods') : tr('فترة واحدة', '1 Period');
      $('accPoliciesBadge').textContent = c3Txt + ' · ' + fTxt + ' · ' + tpTxt;
    }
    if ($('accPriorityBadge')) {
      var wObj = getActiveStudentWeights();
      var wCnt = wObj ? Object.keys(wObj).length : 0;
      $('accPriorityBadge').textContent = wCnt > 0
        ? tr('نشط: ' + wCnt + ' طالبًا', 'Active: ' + wCnt + ' student(s)')
        : tr('غير مفعّل (1×)', 'Default (1×)');
    }
    if ($('accEngineBadge')) {
      var mSol = Number($('maxSolutions') ? $('maxSolutions').value : 1) || 1;
      var pwVal = ($('parallelWorkers') && $('parallelWorkers').value) ? $('parallelWorkers').value : '';
      var hw = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2) || 1)) : 2;
      var wLabel = pwVal ? (pwVal + ' ' + tr('عمال', 'workers')) : (tr('تلقائي ', 'Auto ') + '(' + hw + ')');
      var wsTag = state.warmStartSchedule ? (' · ' + tr('جدول مبدئي ✓', 'Warm-start ✓')) : '';
      $('accEngineBadge').textContent = tr('بدائل: ', 'Options: ') + mSol + ' · ' + wLabel + wsTag;
    }
  }

  function updatePrioritySummaryUI() {
    var el = $('priorityActiveSummary');
    var w = getActiveStudentWeights();
    if (el) {
      if (!w) {
        el.textContent = tr('لا توجد أولويات خاصة مفعّلة حاليًا (جميع الطلاب بوزن متساوٍ 1×).', 'No custom priorities active (all students weighted equally at 1×).');
      } else {
        var cnt = Object.keys(w).length;
        el.textContent = tr('✓ أولوية نشطة لـ ' + cnt + ' طالبًا مطابقًا في التسجيلات الحالية.', '✓ Active priority applied to ' + cnt + ' matched student(s) in current registrations.');
      }
    }
    updateGenAccordionBadges();
  }
  ['enableSeniorPriority', 'enableSpecialPriority'].forEach(function (id) {
    if ($(id)) {
      $(id).addEventListener('change', function () {
        var col = $(id === 'enableSeniorPriority' ? 'seniorPriorityCol' : 'specialPriorityCol');
        if (col) col.style.opacity = $(id).checked ? '1' : '0.6';
        updatePrioritySummaryUI();
      });
    }
  });
  ['consec3Mode', 'fairnessMulti', 'fairnessMode', 'twoPeriodMode', 'twoPeriodCap', 'twoPeriodPenaltyMode', 'maxSolutions', 'parallelWorkers', 'solverSeed'].forEach(function (id) {
    if ($(id)) {
      $(id).addEventListener('change', updateGenAccordionBadges);
      $(id).addEventListener('input', updateGenAccordionBadges);
    }
  });

  function getTwoPeriodCap() { return $('twoPeriodCap') ? ($('twoPeriodCap').value || 'strict_ee') : 'strict_ee'; }
  function getEvalOptions() {
    var tpOn = !!($('twoPeriodMode') && $('twoPeriodMode').checked), tpCap = getTwoPeriodCap();
    return { consecutive3Mode: $('consec3Mode') ? $('consec3Mode').value : 'hard', fairnessMultiConsec: $('fairnessMulti') ? $('fairnessMulti').checked : true, fairnessMode: ($('fairnessMode') && $('fairnessMode').value === 'progressive') ? 'progressive' : 'standard', studentWeights: getActiveStudentWeights(), manualOverrides: state.manualOverrides || [], titaniumLinks: state.titaniumLinks || [], courseDateConstraints: state.courseDateConstraints || [], twoPeriodMode: tpOn, twoPeriodCap: tpCap, allowEasyMediumSameDay: tpOn && tpCap !== 'strict_ee', twoPeriodPenaltyMode: ($('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency') };
  }

  // Navigation
  document.querySelectorAll('nav button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('nav button').forEach(function (x) { x.classList.remove('active'); });
      b.classList.add('active');
      document.querySelectorAll('.panel').forEach(function (x) { x.classList.add('hidden'); });
      $(b.dataset.tab).classList.remove('hidden');
      state.activeTab = b.dataset.tab;
      if (b.dataset.tab === 'calendar' && typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow();
      if (typeof persistActiveSession === 'function') persistActiveSession();
    };
  });

  // Static Browser Engine Status (No Server Required!)
  state.serverVersion = '3.6.8';
  if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 3.6.8', 'Browser Engine · 3.6.8');

  // Student Modal
  $('closeStudentModal').onclick = function () { $('studentModal').classList.add('hidden'); };
  if ($('closeInfoListModal') && $('infoListModal')) {
    $('closeInfoListModal').onclick = function () { $('infoListModal').classList.add('hidden'); };
    $('infoListModal').onclick = function (e) { if (e.target === $('infoListModal')) $('infoListModal').classList.add('hidden'); };
  }

  function getRawStudentName(studentId) {
    return (state.studentNames && state.studentNames[studentId]) ? state.studentNames[studentId] : '';
  }

  var activeComboboxCloseFn = null;
  document.addEventListener('click', function (e) {
    if (activeComboboxCloseFn && (!e.target || !e.target.closest || !e.target.closest('.cb-wrap'))) {
      activeComboboxCloseFn();
    }
  });

  function attachSelectSearch(selectEl, placeholderText, keepFirstAlways) {
    if (!selectEl || !selectEl.parentNode) return;
    selectEl._allOptions = Array.prototype.slice.call(selectEl.options).map(function (opt) {
      return { value: opt.value, text: opt.textContent };
    });
    selectEl.classList.add('cb-native-hidden');

    var wrap = selectEl._cbWrap;
    if (!wrap || !wrap.parentNode) {
      wrap = document.createElement('div');
      wrap.className = 'cb-wrap';
      wrap.innerHTML =
        '<button type="button" class="cb-trigger"><span class="cb-label"></span><span class="cb-arrow">▾</span></button>' +
        '<div class="cb-panel hidden">' +
          '<input type="text" class="cb-search" autocomplete="off">' +
          '<div class="cb-list"></div>' +
        '</div>';
      selectEl.parentNode.insertBefore(wrap, selectEl.nextSibling);
      selectEl._cbWrap = wrap;

      var trigger = wrap.querySelector('.cb-trigger');
      var labelSpan = wrap.querySelector('.cb-label');
      var panel = wrap.querySelector('.cb-panel');
      var searchInp = wrap.querySelector('.cb-search');
      var listEl = wrap.querySelector('.cb-list');
      var hiIdx = -1;
      var currentItems = [];

      function syncTriggerLabel() {
        var all = selectEl._allOptions || [];
        var cur = selectEl.value;
        var found = null;
        for (var i = 0; i < all.length; i++) {
          if (all[i].value === cur) { found = all[i]; break; }
        }
        if (!found && all.length) found = all[0];
        labelSpan.textContent = found ? found.text : tr('— اختر —', '— Select —');
      }
      selectEl._cbSyncLabel = syncTriggerLabel;

      function closePanel() {
        panel.classList.add('hidden');
        if (activeComboboxCloseFn === closePanel) activeComboboxCloseFn = null;
      }

      function selectItem(val) {
        selectEl.value = val;
        syncTriggerLabel();
        closePanel();
        if (typeof selectEl.onchange === 'function') selectEl.onchange();
        else selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      }

      function renderOptions(query) {
        var q = String(query || '').trim().toLowerCase();
        var all = selectEl._allOptions || [];
        currentItems = all.filter(function (o, idx) {
          if (keepFirstAlways && idx === 0 && !q) return true;
          if (!q) return true;
          return o.text.toLowerCase().indexOf(q) >= 0;
        });
        hiIdx = currentItems.length ? 0 : -1;
        if (!currentItems.length) {
          listEl.innerHTML = '<div class="cb-empty">' + escapeHtml(tr('لا توجد مواد مطابقة', 'No matching courses')) + '</div>';
          return;
        }
        var curVal = selectEl.value;
        listEl.innerHTML = currentItems.map(function (o, idx) {
          var cls = 'cb-opt' + (o.value === curVal ? ' cb-sel' : '') + (idx === hiIdx ? ' cb-hi' : '');
          return '<button type="button" class="' + cls + '" data-cb-idx="' + idx + '">' + escapeHtml(o.text) + '</button>';
        }).join('');
        listEl.querySelectorAll('.cb-opt').forEach(function (btn) {
          btn.onclick = function (ev) {
            ev.stopPropagation();
            var idx = Number(btn.getAttribute('data-cb-idx'));
            if (currentItems[idx]) selectItem(currentItems[idx].value);
          };
        });
      }

      function openPanel() {
        if (activeComboboxCloseFn && activeComboboxCloseFn !== closePanel) activeComboboxCloseFn();
        activeComboboxCloseFn = closePanel;
        searchInp.value = ''; renderOptions(''); panel.classList.remove('cb-flip-up'); panel.classList.remove('hidden');
        try { var rect = trigger.getBoundingClientRect(), modalCard = trigger.closest('.modal-card'), bBot = modalCard ? Math.min(window.innerHeight, modalCard.getBoundingClientRect().bottom) : window.innerHeight, bTop = modalCard ? Math.max(0, modalCard.getBoundingClientRect().top) : 0; if ((bBot - rect.bottom) < 245 && (rect.top - bTop) > (bBot - rect.bottom)) panel.classList.add('cb-flip-up'); } catch (_) {}
        setTimeout(function () { searchInp.focus(); }, 10);
      }

      trigger.onclick = function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (panel.classList.contains('hidden')) openPanel();
        else closePanel();
      };

      searchInp.oninput = function () {
        renderOptions(searchInp.value);
      };

      searchInp.onkeydown = function (ev) {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closePanel();
          trigger.focus();
        } else if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          if (currentItems.length) {
            hiIdx = (hiIdx + 1) % currentItems.length;
            listEl.querySelectorAll('.cb-opt').forEach(function (b, i) { b.classList.toggle('cb-hi', i === hiIdx); });
            var activeB = listEl.querySelector('.cb-opt.cb-hi');
            if (activeB && activeB.scrollIntoView) activeB.scrollIntoView({ block: 'nearest' });
          }
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (currentItems.length) {
            hiIdx = (hiIdx - 1 + currentItems.length) % currentItems.length;
            listEl.querySelectorAll('.cb-opt').forEach(function (b, i) { b.classList.toggle('cb-hi', i === hiIdx); });
            var activeB2 = listEl.querySelector('.cb-opt.cb-hi');
            if (activeB2 && activeB2.scrollIntoView) activeB2.scrollIntoView({ block: 'nearest' });
          }
        } else if (ev.key === 'Enter') {
          ev.preventDefault();
          if (hiIdx >= 0 && currentItems[hiIdx]) selectItem(currentItems[hiIdx].value);
        }
      };
    }

    var sInp = wrap.querySelector('.cb-search');
    if (sInp) sInp.placeholder = placeholderText || tr('🔍 اكتب للبحث عن مادة...', '🔍 Type to search course...');
    if (typeof selectEl._cbSyncLabel === 'function') selectEl._cbSyncLabel();
  }

  function getCurrentFairnessPolicy() {
    var on = $('fairnessMulti') ? $('fairnessMulti').checked : true;
    if (!on) return 'off';
    return ($('fairnessMode') && $('fairnessMode').value === 'progressive') ? 'progressive' : 'standard';
  }

  function applyFairnessPolicy(policy) {
    if ($('fairnessMulti')) {
      $('fairnessMulti').checked = (policy !== 'off');
      if (typeof syncFairnessModeUI === 'function') syncFairnessModeUI();
    }
    if ($('fairnessMode') && (policy === 'standard' || policy === 'progressive')) {
      $('fairnessMode').value = policy;
    }
  }

  function reEvaluateAllCompared() {
    if (!state.comparedSchedules.length || !state.registrations) return;
    try {
      readTargetsFromUI();
      state.comparedSchedules.forEach(function (it) {
        var evalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(it.schedule) || !!it._manualTwoPeriod });
        it.data = window.Core.evaluateSchedule(
          it.schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), evalOpts
        );
      });
      renderComparisonTable();
      if (state.activeCompareIdx >= 0 && state.comparedSchedules[state.activeCompareIdx]) {
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      }
      if (typeof persistActiveSession === 'function') persistActiveSession();
    } catch (err) {
      alert(err.message || String(err));
    }
  }

  function openInfoListModal(title, bodyHtml, isWide) {
    if (!$('infoListModal') || !$('infoListModalBody')) return;
    var card = $('infoListModal').querySelector('.modal-card');
    if (card) card.classList.toggle('modal-card-wide', !!isWide);
    if ($('infoListModalTitle')) $('infoListModalTitle').textContent = title;
    $('infoListModalBody').innerHTML = bodyHtml;
    $('infoListModal').classList.remove('hidden');
  }

  function getSharedStudentsAcross(coursesArr) {
    var out = [];
    if (!Array.isArray(coursesArr) || coursesArr.length < 2 || !state.registrations) return out;
    Object.keys(state.registrations).forEach(function (sid) {
      var list = state.registrations[sid] || [];
      for (var i = 0; i < coursesArr.length; i++) {
        if (list.indexOf(coursesArr[i]) < 0) return;
      }
      out.push(sid);
    });
    return out.sort();
  }

  function getSharedStudentsBetween(courseA, courseB) {
    return getSharedStudentsAcross([courseA, courseB]);
  }

  function showSharedStudentsModal(courseOrArr, courseB) {
    var coursesList = Array.isArray(courseOrArr) ? courseOrArr.filter(Boolean) : [courseOrArr, courseB].filter(Boolean);
    var shared = getSharedStudentsAcross(coursesList);
    var title = coursesList.length > 2
      ? tr('الطلاب المشتركون بين المواد المختارة (' + coursesList.length + ')', 'Shared Students Across Selected Courses (' + coursesList.length + ')')
      : tr('الطلاب المشتركون بين مادتين', 'Shared Students Between Courses');
    var joinedHtml = coursesList.map(function (c) { return '<b>' + escapeHtml(c) + '</b>'; }).join(' ∩ ');
    var headerHtml = '<p style="margin:0 0 10px;line-height:1.7;">' + joinedHtml + ' — <span class="badge ' + (shared.length ? 'badge-blue' : 'badge-green') + '">' + shared.length + ' ' + tr('طالبًا', 'student(s)') + '</span></p>';
    if (!shared.length) {
      openInfoListModal(title, headerHtml + '<p class="success">' + tr('لا يوجد طلاب مشتركون في جميع هذه المواد معًا.', 'No students are enrolled in all of these courses simultaneously.') + '</p>');
      return;
    }
    var showNames = hasImportedStudentNames();
    var rows = shared.map(function (sid, idx) {
      var nm = showNames ? getRawStudentName(sid) : '';
      return '<tr><td>' + (idx + 1) + '</td><td><b>' + escapeHtml(sid) + '</b></td>' + (showNames ? ('<td>' + escapeHtml(nm || '—') + '</td>') : '') + '</tr>';
    }).join('');
    var tbl = '<div style="max-height:360px;overflow-y:auto;"><table><tr><th>#</th><th>' + tr('كود الطالب', 'Student ID') + '</th>' + (showNames ? ('<th>' + tr('الاسم', 'Name') + '</th>') : '') + '</tr>' + rows + '</table></div>';
    openInfoListModal(title, headerHtml + tbl);
  }

  function computeEditImpact(prevEv, nextEv, prevSched, nextSched) {
    if (!prevEv || !nextEv) return null;
    var prevMap = {};
    (prevEv.all_student_cases || prevEv.worst_student_cases || []).forEach(function (c) { prevMap[c.student] = c; });
    var nextList = nextEv.all_student_cases || nextEv.worst_student_cases || [];
    var changedCourses = new Set();
    var allKeys = new Set(Object.keys(prevSched || {}).concat(Object.keys(nextSched || {})));
    allKeys.forEach(function (c) {
      if ((prevSched ? prevSched[c] : undefined) !== (nextSched ? nextSched[c] : undefined)) changedCourses.add(c);
    });
    if (!changedCourses.size) return null;

    var improved = [];
    var worsened = [];
    var unchangedCount = 0;
    nextList.forEach(function (nc) {
      var sid = nc.student;
      var pc = prevMap[sid];
      var enrolled = (state.registrations && state.registrations[sid]) ? state.registrations[sid] : [];
      var touched = enrolled.some(function (c) { return changedCourses.has(c); });
      var oldPen = pc ? ((pc.student_objective_share !== undefined) ? pc.student_objective_share : (pc.student_penalty || 0)) : 0;
      var newPen = (nc.student_objective_share !== undefined) ? nc.student_objective_share : (nc.student_penalty || 0);
      var old3 = pc ? (pc.consecutive_exam_days >= 3) : false;
      var new3 = nc.consecutive_exam_days >= 3;
      if (!touched && oldPen === newPen && old3 === new3) return;
      var delta = newPen - oldPen;
      if (delta < 0 || (old3 && !new3)) {
        improved.push({ student: sid, oldPen: oldPen, newPen: newPen, delta: delta, old3: old3, new3: new3, studentCase: nc, prevStudentCase: pc || null });
      } else if (delta > 0 || (!old3 && new3)) {
        worsened.push({ student: sid, oldPen: oldPen, newPen: newPen, delta: delta, old3: old3, new3: new3, studentCase: nc, prevStudentCase: pc || null });
      } else {
        unchangedCount++;
      }
    });
    improved.sort(function (a, b) { return a.delta - b.delta; });
    worsened.sort(function (a, b) { return b.delta - a.delta; });
    return {
      courses: Array.from(changedCourses),
      totalTouched: improved.length + worsened.length + unchangedCount,
      improved: improved,
      worsened: worsened,
      unchangedCount: unchangedCount,
      schedule: Object.assign({}, nextSched || {}),
      prevSchedule: Object.assign({}, prevSched || {})
    };
  }

  function renderImpactBannerHtml(ownerObj, prefix) {
    if (!ownerObj || ownerObj._impactHidden) return '';
    var mode = ownerObj._impactMode === 'total' ? 'total' : 'last', imp = (mode === 'total') ? (ownerObj._totalImpact || ownerObj._lastImpact) : (ownerObj._lastImpact || ownerObj._totalImpact);
    if (!imp || !imp.totalTouched) return '';
    var hasBoth = !!(ownerObj._lastImpact && ownerObj._totalImpact && ownerObj._lastImpact !== ownerObj._totalImpact), titleLbl = mode === 'total' ? tr('محصلة التعديلات مقارنةً بالأصلي', 'Cumulative Impact vs. Original') : tr('أثر التعديل الأخير', 'Last Edit Impact'), cLbl = imp.courses.length <= 2 ? imp.courses.join('، ') : (imp.courses.length + ' ' + tr('مواد', 'courses'));
    var toggleHtml = hasBoth ? ('<div class="impact-mode-toggle"><button type="button" id="' + prefix + 'ImpModeLast" class="' + (mode === 'last' ? 'active' : '') + '">' + tr('آخر خطوة', 'Last Step') + '</button><button type="button" id="' + prefix + 'ImpModeTotal" class="' + (mode === 'total' ? 'active' : '') + '">' + tr('محصلة التعديلات', 'Total vs. Orig.') + '</button></div>') : '';
    return '<div class="impact-banner"><div><b>📊 ' + titleLbl + '</b> (' + escapeHtml(cLbl) + '): ' + tr('تأثر ', 'Affected ') + '<b>' + imp.totalTouched + '</b> ' + tr('طالبًا', 'student(s)') + ' · <span class="badge badge-green">✓ ' + tr('تحسّن: ', 'Improved: ') + imp.improved.length + '</span> <span class="badge ' + (imp.worsened.length ? 'badge-red' : 'badge-green') + '">⚠️ ' + tr('زاد ضغطهم: ', 'Worsened: ') + imp.worsened.length + '</span>' + (imp.unchangedCount ? (' · <span class="muted">' + tr('بدون تغيير: ', 'Unchanged: ') + imp.unchangedCount + '</span>') : '') + '</div><div class="impact-actions">' + toggleHtml + ((imp.improved.length || imp.worsened.length) ? ('<button type="button" id="' + prefix + 'ImpactDetailsBtn" class="link-count-btn">' + tr('عرض التفاصيل', 'View Details') + '</button>') : '') + '<button type="button" id="' + prefix + 'ImpactHideBtn" class="impact-close-btn" title="' + escapeHtml(tr('إخفاء شريط أثر التعديل', 'Hide edit impact bar')) + '">×</button></div></div>';
  }
  function bindImpactBannerControls(ownerObj, prefix, rerenderFn) {
    if (!ownerObj) return;
    var activeImp = (ownerObj._impactMode === 'total') ? (ownerObj._totalImpact || ownerObj._lastImpact) : (ownerObj._lastImpact || ownerObj._totalImpact);
    if ($(prefix + 'ImpactDetailsBtn') && activeImp) $(prefix + 'ImpactDetailsBtn').onclick = function () { showImpactModal(activeImp); };
    if ($(prefix + 'ImpModeLast')) $(prefix + 'ImpModeLast').onclick = function () { ownerObj._impactMode = 'last'; rerenderFn(); };
    if ($(prefix + 'ImpModeTotal')) $(prefix + 'ImpModeTotal').onclick = function () { ownerObj._impactMode = 'total'; rerenderFn(); };
    if ($(prefix + 'ImpactHideBtn')) $(prefix + 'ImpactHideBtn').onclick = function () { ownerObj._impactHidden = true; rerenderFn(); };
    if ($(prefix + 'ImpactShowBtn')) $(prefix + 'ImpactShowBtn').onclick = function () { ownerObj._impactHidden = false; rerenderFn(); };
  }

  function showImpactModal(imp) {
    if (!imp) return;
    var hasNames = hasImportedStudentNames();
    var rowBySid = {};
    (imp.worsened || []).concat(imp.improved || []).forEach(function (r) {
      if (r.studentCase) rowBySid[r.student] = r;
    });

    function renderImpactBody() {
      var namesOn = isStudentNamesActive();
      function buildTbl(arr, isWorse) {
        if (!arr.length) return '<p class="muted">' + tr('لا يوجد.', 'None.') + '</p>';
        return '<table><tr><th>' + tr('الطالب', 'Student') + '</th><th>' + tr('قبل', 'Before') + '</th><th>' + tr('بعد', 'After') + '</th><th>' + tr('الفرق', 'Delta') + '</th><th>' + tr('الجدول', 'Schedule') + '</th></tr>' +
          arr.map(function (r) {
            var nm = namesOn ? getStudentName(r.student) : '';
            var lbl = nm ? (nm + ' [' + r.student + ']') : r.student;
            var dTxt = (r.delta > 0 ? '+' : '') + r.delta;
            var viewBtn = r.studentCase
              ? ('<button type="button" class="link-count-btn" data-imp-view-sid="' + escapeHtml(r.student) + '">' + tr('مقارنة قبل/بعد', 'Before / After') + '</button>')
              : '—';
            var sdTag = (r.studentCase && r.studentCase.same_day_double_pairs > 0) ? (' <span class="badge badge-amber">⚡ ' + tr('فترتين', '2/day') + '</span>') : ''; return '<tr><td><b>' + escapeHtml(lbl) + '</b>' + sdTag + '</td><td>' + r.oldPen + '</td><td>' + r.newPen + '</td><td><span class="badge ' + (isWorse ? 'badge-red' : 'badge-green') + '">' + dTxt + '</span></td><td>' + viewBtn + '</td></tr>';
          }).join('') + '</table>';
      }
      var toggleHtml = hasNames
        ? ('<label class="inline-check" style="font-size:13px;"><input type="checkbox" id="impModalNamesToggle"' + (namesOn ? ' checked' : '') + '> ' + tr('🔒 إظهار أسماء الطلاب', '🔒 Show Student Names') + '</label>')
        : '';
      var html =
        '<div class="flex-between" style="margin-bottom:10px;gap:10px;flex-wrap:wrap;">' +
          '<div>' + tr('المواد المعدّلة: ', 'Modified course(s): ') + '<b>' + escapeHtml(imp.courses.join('، ')) + '</b></div>' +
          toggleHtml +
        '</div>' +
        '<div style="max-height:430px;overflow-y:auto;">' +
          '<h4 style="margin:8px 0 6px;color:#b42318;">⚠️ ' + tr('طلاب زاد ضغطهم', 'Students with Increased Pressure') + ' (' + imp.worsened.length + ')</h4>' + buildTbl(imp.worsened, true) +
          '<h4 style="margin:14px 0 6px;color:#0f766e;">✓ ' + tr('طلاب تحسّن وضعهم', 'Students Who Improved') + ' (' + imp.improved.length + ')</h4>' + buildTbl(imp.improved, false) +
        '</div>';
      openInfoListModal(tr('📊 تفاصيل الطلاب المتأثرين بالتعديل', '📊 Affected Students Breakdown'), html, false);
      if ($('impModalNamesToggle')) {
        $('impModalNamesToggle').onchange = function () {
          state.showStudentNames = !!$('impModalNamesToggle').checked;
          if (typeof persistActiveSession === 'function') persistActiveSession();
          renderImpactBody();
        };
      }
      if ($('infoListModalBody')) {
        $('infoListModalBody').querySelectorAll('[data-imp-view-sid]').forEach(function (btn) {
          btn.onclick = function () {
            var sid = btn.getAttribute('data-imp-view-sid');
            var r = rowBySid[sid];
            if (r && r.studentCase) {
              openStudentModal(r.studentCase, imp.schedule || null, {
                prevCase: r.prevStudentCase || null,
                prevSchedule: imp.prevSchedule || null,
                changedCourses: imp.courses || []
              });
            }
          };
        });
      }
    }
    renderImpactBody();
  }
  $('studentModal').onclick = function (e) { if (e.target === $('studentModal')) $('studentModal').classList.add('hidden'); };

  // Calendar mode toggle
  function getCalendarMode() {
    var checked = document.querySelector('input[name="calMode"]:checked');
    return checked ? checked.value : 'fixed';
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
    if ($('tpRealisticHint')) $('tpRealisticHint').classList.toggle('hidden', !(on && $('twoPeriodPenaltyMode') && $('twoPeriodPenaltyMode').value === 'realistic'));
  }
  if ($('twoPeriodMode')) { $('twoPeriodMode').onchange = syncTwoPeriodUI; syncTwoPeriodUI(); }
  if ($('twoPeriodPenaltyMode')) $('twoPeriodPenaltyMode').addEventListener('change', syncTwoPeriodUI);
  function syncFairnessModeUI() {
    if (!$('fairnessMulti')) return;
    if ($('fairnessModeWrap')) $('fairnessModeWrap').classList.toggle('hidden', !$('fairnessMulti').checked);
  }
  if ($('fairnessMulti')) {
    $('fairnessMulti').onchange = syncFairnessModeUI;
    syncFairnessModeUI();
  }
  function syncPriorityMaskBtnUI() {
    if ($('togglePriorityMaskBtn')) {
      $('togglePriorityMaskBtn').textContent = state.maskPriorityNames
        ? tr('👁️ إظهار الأسماء هنا', '👁️ Show Names Here')
        : tr('🙈 إخفاء الأسماء هنا', '🙈 Hide Names Here');
    }
  }
  if ($('togglePriorityMaskBtn')) {
    $('togglePriorityMaskBtn').onclick = function () {
      state.maskPriorityNames = !state.maskPriorityNames;
      syncPriorityMaskBtnUI();
      renderPriorityChips('senior');
      renderPriorityChips('special');
    };
  }
  if ($('quickWarmStartBtn') && $('warmStartFile')) {
    $('quickWarmStartBtn').onclick = function () {
      $('warmStartFile').click();
    };
  }
    ['seniorIdsInput', 'seniorWeightSelect', 'specialIdsInput', 'specialWeightSelect'].forEach(function (id) {
    if ($(id)) {
      $(id).addEventListener('change', updatePrioritySummaryUI);
      $(id).addEventListener('input', updatePrioritySummaryUI);
    }
  });
  if ($('seniorSearchInput')) {
    $('seniorSearchInput').addEventListener('input', function () { handlePrioritySearch('senior'); });
  }
  if ($('specialSearchInput')) {
    $('specialSearchInput').addEventListener('input', function () { handlePrioritySearch('special'); });
  }
  document.querySelectorAll('input[name="calMode"]').forEach(function (r) {
    r.onchange = function () { syncCalendarModeUI(); if (typeof persistActiveSession === 'function') persistActiveSession(); if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow(); };
  });
  syncCalendarModeUI();

  function todayLocalIso(offsetDays) {
    var d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var userEditedCalendarDates = false;
  if ($('start')) { if (!$('start').value) $('start').value = todayLocalIso(0); $('start').addEventListener('change', function () { userEditedCalendarDates = true; if (typeof persistActiveSession === 'function') persistActiveSession(); if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow(); }); }
  if ($('end')) { if (!$('end').value) $('end').value = todayLocalIso(25); $('end').addEventListener('change', function () { userEditedCalendarDates = true; if (typeof persistActiveSession === 'function') persistActiveSession(); if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow(); }); }
  if ($('maxHorizon')) $('maxHorizon').addEventListener('change', function () { if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow(); });
  document.querySelectorAll('#weekdayChoices input[type="checkbox"]').forEach(function (cb) { cb.addEventListener('change', function () { if (typeof persistActiveSession === 'function') persistActiveSession(); if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow(); }); });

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

      state.isDemoMode = false;
    state.importBannerState = null;
      state.registrations = data.registrations;
      state.studentNames = data.student_names || {};
      state.studentLevels = data.student_levels || {};
      state.originalImportSnapshot = { registrations: JSON.parse(JSON.stringify(data.registrations || {})), studentNames: Object.assign({}, data.student_names || {}), studentLevels: Object.assign({}, data.student_levels || {}), courses: (data.courses || []).slice() };
      state.selectedSeniorIds = [];
      state.selectedSpecialIds = [];
      state.specialStudentWeights = {};
    state.seniorStudentWeights = {};
    state.seniorLevelWeights = {};
    state.excludedLevelStudents = {};
      state.seniorStudentWeights = {};
      state.seniorLevelWeights = {};
      state.excludedLevelStudents = {};
      renderPriorityChips('senior');
      renderPriorityChips('special');
    updateGenAccordionBadges();
      populateSeniorLevelDropdown();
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
      if ($('accOverrides')) $('accOverrides').open = !!(state.manualOverrides && state.manualOverrides.length);
      if ($('accTitanium')) $('accTitanium').open = !!(state.titaniumLinks && state.titaniumLinks.length);
      if ($('accDateConstraints')) $('accDateConstraints').open = !!(state.courseDateConstraints && state.courseDateConstraints.length);
      state.conflicts = data.registration_conflicts || [];
      renderConflictReport(state.conflicts);

      var noteParts = [];
      if (restoredCount > 0) noteParts.push(tr('تم استرجاع إعدادات محفوظة لـ ' + restoredCount + ' مادة تلقائيًا.', 'Auto-restored saved settings for ' + restoredCount + ' course(s).'));
      if (data.courses_without_dates && data.courses_without_dates.length) {
        noteParts.push(tr('تنبيه: توجد مواد بلا تاريخ امتحان ظاهر في الملف (' + data.courses_without_dates.join('، ') + ') وتم الإبقاء عليها كمواد امتحانية تحريرية افتراضيًا — يمكنك استبعاد غير التحريري منها يدويًا.', 'Note: Courses without an exam date in the file (' + data.courses_without_dates.join(', ') + ') were kept as written exams by default — uncheck any non-written ones manually.'));
      }
      state.importBannerState = {
        kind: 'import',
        duplicates: data.duplicate_rows_ignored || 0,
        restoredCount: restoredCount || 0,
        extractedScheduleCount: (data.extracted_schedule_count && $('autoEvalImported') && $('autoEvalImported').checked) ? data.extracted_schedule_count : 0,
        coursesWithoutDates: (data.courses_without_dates || []).slice()
      };
      renderImportSummary();
      $('courseSettings').classList.remove('hidden');
      if (typeof syncDataPresenceUI === 'function') syncDataPresenceUI();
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
      state.importBannerState = { kind: 'settings_loaded' }; renderImportSummary();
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
    attachSelectSearch($('ovCourseA'), tr('🔍 ابحث عن المادة الأولى...', '🔍 Search first course...'), true);
    attachSelectSearch($('ovCourseB'), tr('🔍 ابحث عن المادة الثانية...', '🔍 Search second course...'), true);
    $('titaniumPicker').innerHTML = wc.map(function (c) {
      return '<label class="titanium-opt" data-tit-name="' + escapeHtml(c.toLowerCase()) + '"><input type="checkbox" class="tit-chk" value="' + escapeHtml(c) + '"> ' + escapeHtml(c) + '</label>';
    }).join('') || '<span class="muted">' + tr('استورد المواد أولًا.', 'Import courses first.') + '</span>';
    if ($('titaniumPicker') && $('titaniumPicker').parentNode && wc.length) {
      var tInp = $('titaniumSearchInput');
      if (!tInp) {
        tInp = document.createElement('input');
        tInp.type = 'text';
        tInp.id = 'titaniumSearchInput';
        tInp.className = 'select-search-input';
        tInp.style.maxWidth = '340px';
        tInp.autocomplete = 'off';
        $('titaniumPicker').parentNode.insertBefore(tInp, $('titaniumPicker'));
        tInp.addEventListener('input', function () {
          var q = String(tInp.value || '').trim().toLowerCase();
          $('titaniumPicker').querySelectorAll('[data-tit-name]').forEach(function (lbl) {
            lbl.classList.toggle('hidden', !!q && lbl.getAttribute('data-tit-name').indexOf(q) < 0);
          });
        });
      }
      tInp.placeholder = tr('🔍 ابحث لتصفية مواد مجموعة نفس اليوم...', '🔍 Search courses for same-day group...');
      tInp.value = '';
    }
    if ($('dcCourse')) {
      $('dcCourse').innerHTML = opts;
      attachSelectSearch($('dcCourse'), tr('🔍 ابحث عن المادة...', '🔍 Search course...'), true);
    }
    renderOverridesList();
    renderTitaniumList();
    renderDateConstraintsList();
  }

  function updateRuleCountBadges() { var ovC = (state.manualOverrides || []).length, titC = (state.titaniumLinks || []).length, dcC = (state.courseDateConstraints || []).length; if ($('ovCountBadge')) $('ovCountBadge').textContent = ovC ? (ovC + ' ' + tr('نشط', 'active')) : '0'; if ($('titCountBadge')) $('titCountBadge').textContent = titC ? (titC + ' ' + tr('مجموعة', 'group(s)')) : '0'; if ($('dcCountBadge')) $('dcCountBadge').textContent = dcC ? (dcC + ' ' + tr('قيد نشط', 'active')) : '0'; }
  function renderOverridesList() {
    updateRuleCountBadges();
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
    updateRuleCountBadges();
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
    updateRuleCountBadges();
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
      state.importBannerState = { kind: 'settings_saved' }; renderImportSummary();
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
      h += '<details class="conflict-course" data-conflict-course="' + escapeHtml(c) + '" open><summary>' + escapeHtml(c) + '<span class="summary-count">' + rel.length + ' ' + tr('مواد متعارضة', 'conflicting courses') + '</span></summary><table><tr><th>' + tr('المادة المتعارضة معها', 'Conflicting Course') + '</th><th>' + tr('الطلاب المشتركون', 'Shared Students') + '</th></tr>' + rel.map(function (x) { return '<tr><td>' + escapeHtml(x.name) + '</td><td>' + (x.count > 0 ? ('<button type="button" class="link-count-btn" data-shared-a="' + escapeHtml(c) + '" data-shared-b="' + escapeHtml(x.name) + '" title="' + escapeHtml(tr('اضغط لعرض أكواد الطلاب المشتركين', 'Click to view shared student IDs')) + '">' + x.count + ' ' + tr('طالب', 'students') + '</button>') : '0') + '</td></tr>'; }).join('') + '</table></details>';
    });
    $('conflictReport').innerHTML = h + '</div>';
    $('conflictReport').querySelectorAll('[data-shared-a]').forEach(function (btn) {
      btn.onclick = function () {
        showSharedStudentsModal(btn.getAttribute('data-shared-a'), btn.getAttribute('data-shared-b'));
      };
    });
    $('conflictCourseFilter').onchange = function () {
      var v = $('conflictCourseFilter').value;
      document.querySelectorAll('[data-conflict-course]').forEach(function (el) {
        el.classList.toggle('hidden', !!v && el.getAttribute('data-conflict-course') !== v);
        if (v && el.getAttribute('data-conflict-course') === v) el.open = true;
      });
    };
    attachSelectSearch($('conflictCourseFilter'), tr('🔍 ابحث عن مادة في التقرير...', '🔍 Search course in report...'), true);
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
        refreshVisualCalendarNow();
      };
    });
  }
  renderHolidayList();
  function syncCalBrushUI() { if ($('calBrushStudy')) $('calBrushStudy').classList.toggle('active', !state.calBrushNonStudy); if ($('calBrushNonStudy')) $('calBrushNonStudy').classList.toggle('active', !!state.calBrushNonStudy); }
  if ($('calBrushStudy')) $('calBrushStudy').onclick = function () { state.calBrushNonStudy = false; syncCalBrushUI(); };
  if ($('calBrushNonStudy')) $('calBrushNonStudy').onclick = function () { state.calBrushNonStudy = true; syncCalBrushUI(); };
  syncCalBrushUI();
  function getBlockedWeekdays() { return Array.prototype.slice.call(document.querySelectorAll('#weekdayChoices input:checked')).map(function (x) { return Number(x.value); }); }
  function renderVisualCalendar(startIso, endIso, eligibleSet, blockedSet, studyHolSet, nonStudyHolSet) {
    var startD = new Date(startIso + 'T00:00:00'), endD = new Date(endIso + 'T00:00:00');
    var monthNames = isEn() ? ['January','February','March','April','May','June','July','August','September','October','November','December'] : ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    var dayHdrs = isEn() ? ['Sat','Sun','Mon','Tue','Wed','Thu','Fri'] : ['سبت','أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة'];
    function satCol(jsDay) { return (jsDay + 1) % 7; }
    function pyWeekday(jsDay) { return (jsDay + 6) % 7; }
    var html = '<div class="cal-interactive-hint">' + tr('💡 <b>تحديد تفاعلي مباشر:</b> اضغط أو اسحب على أي يوم لإضافته أو إزالته حسب النوع المختار أعلاه (وعلى اللاب يمكنك أيضًا الضغط مع <b>Ctrl / Shift</b> لإجازة لا تُحسب مذاكرة مباشرة).', '💡 <b>Direct Interactive Calendar:</b> Click or drag across days to add/remove holidays using the active mode above.') + '</div><div class="cal-legend"><span><i class="cal-dot" style="background:#e6f6ec;border:1px solid #a6dfc0;"></i> ' + tr('يوم امتحان متاح', 'Eligible Exam Day') + ' (' + eligibleSet.size + ')</span><span><i class="cal-dot" style="background:#e2e8f0;"></i> ' + tr('إجازة أسبوعية', 'Weekly Off') + '</span><span><i class="cal-dot" style="background:#fff6df;border:1px solid #f0d080;"></i> ' + tr('إجازة عادية (تُحسب مذاكرة)', 'Regular Holiday (Study)') + '</span><span><i class="cal-dot" style="background:#f3e8ff;border:1px solid #d8b4fe;"></i> ' + tr('إجازة لا تُحسب مذاكرة', 'Non-Study Holiday') + '</span></div><div class="cal-months">';
    var curY = startD.getFullYear(), curM = startD.getMonth(), endY = endD.getFullYear(), endM = endD.getMonth();
    while (curY < endY || (curY === endY && curM <= endM)) {
      var firstDay = new Date(curY, curM, 1), daysInMonth = new Date(curY, curM + 1, 0).getDate();
      html += '<div class="cal-month"><h4>' + monthNames[curM] + ' ' + curY + '</h4><div class="cal-grid">' + dayHdrs.map(function (h) { return '<div class="cal-hdr">' + h + '</div>'; }).join('');
      for (var p = 0; p < satCol(firstDay.getDay()); p++) html += '<div class="cal-cell empty"></div>';
      for (var day = 1; day <= daysInMonth; day++) {
        var dtObj = new Date(curY, curM, day), iso = curY + '-' + String(curM + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0'), cls = 'out', title = iso;
        if (dtObj >= startD && dtObj <= endD) {
          if (nonStudyHolSet.has(iso)) { cls = 'hol-nostudy'; title = iso + tr(' (إجازة لا تُحسب للمذاكرة)', ' (Non-study holiday)'); }
          else if (studyHolSet.has(iso)) { cls = 'hol-study'; title = iso + tr(' (إجازة تُحسب مذاكرة)', ' (Study holiday)'); }
          else if (blockedSet.has(pyWeekday(dtObj.getDay()))) { cls = 'weekly'; title = iso + tr(' (إجازة أسبوعية)', ' (Weekly off)'); }
          else if (eligibleSet.has(iso)) { cls = 'exam'; title = iso + tr(' (يوم امتحان متاح)', ' (Eligible exam day)'); }
        }
        var isInteractive = (dtObj >= startD && dtObj <= endD && cls !== 'weekly');
        html += '<div class="cal-cell ' + cls + (isInteractive ? ' cal-interactive' : '') + '"' + (isInteractive ? ' data-cal-date="' + iso + '"' : '') + ' title="' + title + '">' + day + '</div>';
      }
      html += '</div></div>'; curM++; if (curM > 11) { curM = 0; curY++; }
    }
    return html + '</div>';
  }
  function refreshVisualCalendarNow() {
    if (!$('calendarResult')) return;
    try {
      var mode = getCalendarMode(); if (!$('start') || !$('start').value) { $('calendarResult').innerHTML = ''; return; }
      var payload = { mode: mode, start_date: $('start').value, end_date: mode === 'fixed' ? ($('end') ? $('end').value : null) : null, max_horizon_days: Number($('maxHorizon') ? $('maxHorizon').value : 60) || 60, blocked_weekdays: getBlockedWeekdays(), holidays: getRegularHolidays(), non_study_holidays: getNonStudyHolidays() };
      var allH = payload.holidays.concat(payload.non_study_holidays), eligDays, calEndIso;
      if (payload.mode === 'auto') { var hRes = window.Core.eligibleDatesHorizon(payload.start_date, payload.max_horizon_days, payload.blocked_weekdays, allH); eligDays = hRes.dates; calEndIso = hRes.endDate; }
      else { if (!payload.end_date) { $('calendarResult').innerHTML = ''; return; } eligDays = window.Core.eligibleDates(payload.start_date, payload.end_date, payload.blocked_weekdays, allH); calEndIso = payload.end_date; }
      $('calendarResult').innerHTML = renderVisualCalendar(payload.start_date, calEndIso, new Set(eligDays), new Set(payload.blocked_weekdays), new Set(payload.holidays), new Set(payload.non_study_holidays));
      bindInteractiveCalendar($('calendarResult'));
    } catch (e) { showError('calendarResult', e); }
  }
  function bindInteractiveCalendar(containerEl) {
    if (!containerEl) return;
    var cells = Array.prototype.slice.call(containerEl.querySelectorAll('[data-cal-date]')); if (!cells.length) return;
    var isDragging = false, dragStartIso = null, dragEndIso = null, dragNonStudy = false;
    function highlightRange(aIso, bIso) { var lo = aIso <= bIso ? aIso : bIso, hi = aIso <= bIso ? bIso : aIso; for (var i = 0; i < cells.length; i++) { var dt = cells[i].getAttribute('data-cal-date'); cells[i].classList.toggle('cal-selecting', dt >= lo && dt <= hi); } }
    function applyRangeToggle(aIso, bIso, forceCountsStudy) {
      var lo = aIso <= bIso ? aIso : bIso, hi = aIso <= bIso ? bIso : aIso, rangeDates = cells.map(function (el) { return el.getAttribute('data-cal-date'); }).filter(function (dt) { return dt >= lo && dt <= hi; });
      if (!rangeDates.length) return;
      var countsStudy = (forceCountsStudy !== undefined) ? !!forceCountsStudy : !state.calBrushNonStudy, existingMap = {}; state.holidays.forEach(function (h) { existingMap[h.date] = h; });
      var startEx = existingMap[aIso], removing = !!(startEx && startEx.countsAsStudy === countsStudy), rangeSet = new Set(rangeDates);
      state.holidays = state.holidays.filter(function (h) { return !rangeSet.has(h.date); });
      if (!removing) { rangeDates.forEach(function (dt) { state.holidays.push({ date: dt, countsAsStudy: countsStudy }); }); state.holidays.sort(function (x, y) { return x.date.localeCompare(y.date); }); }
      renderHolidayList(); if (typeof persistActiveSession === 'function') persistActiveSession(); refreshVisualCalendarNow();
    }
    cells.forEach(function (cell) {
      var dt = cell.getAttribute('data-cal-date');
      cell.onmousedown = function (e) { if (e.button !== 0) return; e.preventDefault(); isDragging = true; dragStartIso = dt; dragEndIso = dt; dragNonStudy = !!(state.calBrushNonStudy || e.ctrlKey || e.shiftKey || e.metaKey); highlightRange(dragStartIso, dragEndIso); };
      cell.onmouseenter = function () { if (!isDragging) return; dragEndIso = dt; highlightRange(dragStartIso, dragEndIso); };
    });
    function finishDrag() { if (!isDragging) return; isDragging = false; var a = dragStartIso, b = dragEndIso || dragStartIso, countsStudyFlag = !dragNonStudy; dragStartIso = null; dragEndIso = null; dragNonStudy = false; if (a) applyRangeToggle(a, b, countsStudyFlag); }
    if (containerEl._calMouseUp) document.removeEventListener('mouseup', containerEl._calMouseUp);
    containerEl._calMouseUp = finishDrag; document.addEventListener('mouseup', finishDrag);
  }
  refreshVisualCalendarNow();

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

  function openStudentModal(studentCase, fullSchedule, compareCtx) {
    var hasCompare = !!(compareCtx && compareCtx.prevCase);
    var activeView = 'after';

    // Map old/new dates per course for this student (for moved badges & diff summary)
    var oldDateByCourse = {};
    var newDateByCourse = {};
    var movedItems = [];
    if (hasCompare) {
      (compareCtx.prevCase.exams || []).forEach(function (ex) { oldDateByCourse[ex.course] = ex.date; });
      (studentCase.exams || []).forEach(function (ex) { newDateByCourse[ex.course] = ex.date; });
      var chSet = new Set(compareCtx.changedCourses || []);
      var allStudentCourses = new Set(Object.keys(oldDateByCourse).concat(Object.keys(newDateByCourse)));
      allStudentCourses.forEach(function (c) {
        var oldD = oldDateByCourse[c] || null;
        var newD = newDateByCourse[c] || null;
        if (oldD !== newD && (oldD && newD || chSet.has(c))) {
          movedItems.push({
            course: c,
            from: oldD || tr('غير مجدولة', 'Unscheduled'),
            to: newD || tr('غير مجدولة', 'Unscheduled')
          });
        }
      });
    }

    function renderStudentModalView() {
      var curCase = (hasCompare && activeView === 'before') ? compareCtx.prevCase : studentCase;
      var curSched = (hasCompare && activeView === 'before') ? (compareCtx.prevSchedule || null) : fullSchedule;
      var sName = getStudentName(curCase.student);
      var sDisplay = sName ? (sName + ' [' + curCase.student + ']') : curCase.student;
      var viewTag = hasCompare ? (' · ' + (activeView === 'before' ? tr('قبل التعديل', 'Before Edit') : tr('بعد التعديل', 'After Edit'))) : '';
      $('studentModalTitle').textContent = tr('الجدول البصري للطالب: ', 'Visual Timetable for Student: ') + sDisplay + ' (' + curCase.exam_count + ' ' + tr('امتحانات', 'exams') + ' · ' + curCase.consecutive_exam_pairs + ' ' + tr('تتالي', 'consec.') + ')' + viewTag;

      var exams = curCase.exams || [];
      var myCoursesMap = {};
      var dateExamCount = {};
      exams.forEach(function (ex) {
        myCoursesMap[ex.course] = ex;
        dateExamCount[ex.date] = (dateExamCount[ex.date] || 0) + 1;
      });

      var diffBannerHtml = '';
      if (hasCompare) {
        var oldPen = (compareCtx.prevCase.student_objective_share !== undefined) ? compareCtx.prevCase.student_objective_share : (compareCtx.prevCase.student_penalty || 0);
        var newPen = (studentCase.student_objective_share !== undefined) ? studentCase.student_objective_share : (studentCase.student_penalty || 0);
        var dPen = newPen - oldPen;
        var dPenTxt = (dPen > 0 ? '+' : '') + dPen;
        var dPenCls = dPen > 0 ? 'badge-red' : (dPen < 0 ? 'badge-green' : 'badge-blue');
        var oldPairs = compareCtx.prevCase.consecutive_exam_pairs || 0;
        var newPairs = studentCase.consecutive_exam_pairs || 0;
        var arrow = isEn() ? ' → ' : ' ← ';
        var movedHtml = movedItems.length
          ? ('<div class="stu-diff-moved-list">' + movedItems.map(function (mv) {
              return '<span class="stu-moved-tag">↔ ' + escapeHtml(mv.course) + ': ' + escapeHtml(mv.from) + arrow + escapeHtml(mv.to) + '</span>';
            }).join('') + '</div>')
          : '';
        diffBannerHtml =
          '<div class="stu-diff-banner">' +
            '<div class="stu-diff-summary">' +
              '<div>' +
                '<b>' + tr('الضغط:', 'Pressure:') + '</b> ' + oldPen + arrow + '<b>' + newPen + '</b> <span class="badge ' + dPenCls + '">' + dPenTxt + '</span>' +
                ' · <b>' + tr('التتاليات:', 'Consec. Pairs:') + '</b> ' + oldPairs + arrow + '<b>' + newPairs + '</b>' +
              '</div>' +
              movedHtml +
            '</div>' +
            '<div class="stu-diff-toggle">' +
              '<button type="button" id="stuDiffAfterBtn" class="' + (activeView === 'after' ? 'active' : '') + '">' + tr('بعد التعديل (الحالي)', 'After Edit (Current)') + '</button>' +
              '<button type="button" id="stuDiffBeforeBtn" class="' + (activeView === 'before' ? 'active' : '') + '">' + tr('قبل التعديل', 'Before Edit') + '</button>' +
            '</div>' +
          '</div>';
      }

      // 1. Chronological student courses table
      var examRows = exams.map(function (ex) {
        var isSameDayDouble = (dateExamCount[ex.date] || 0) >= 2;
        var gapTxt = ex.gap_before === null ? tr('أول امتحان', 'First Exam') : (ex.gap_before === 0 ? tr('0 يوم (متتالي ⚠️)', '0 days (Consec. ⚠️)') : (ex.gap_before === 1 ? tr('يوم واحد', '1 day') : ex.gap_before + ' ' + tr('أيام', 'days')));
        var shortWarn = ex.gap_before !== null && (ex.gap_before === 0 || ex.gap_before < ex.target_days);
        var showPer = curSched && scheduleHasPeriods(curSched);
        var perTag = showPer ? (' <span class="badge ' + (isSameDayDouble ? 'badge-amber' : 'badge-blue') + '">' + (ex.period === 2 ? tr('فترة 2', 'P2') : tr('فترة 1', 'P1')) + '</span>') : '';
        var sdTag = isSameDayDouble ? (' · ' + tr('فترتين نفس اليوم ⚠️', '2 Exams Same Day ⚠️')) : '';
        var gapBadgeCls = shortWarn ? 'badge-red' : (isSameDayDouble ? 'badge-amber' : 'badge-green');
        var movedBadge = '';
        if (hasCompare && oldDateByCourse[ex.course] !== newDateByCourse[ex.course]) {
          if (activeView === 'after') {
            movedBadge = '<span class="stu-moved-tag">' + (oldDateByCourse[ex.course] ? (tr('نُقلت من ', 'Moved from ') + escapeHtml(oldDateByCourse[ex.course])) : tr('أُضيفت للجدول', 'Newly scheduled')) + '</span>';
          } else {
            movedBadge = '<span class="stu-moved-tag">' + (newDateByCourse[ex.course] ? (tr('نُقلت إلى ', 'Moved to ') + escapeHtml(newDateByCourse[ex.course])) : tr('أُزيلت (غير مجدولة)', 'Unscheduled')) + '</span>';
          }
        }
        return '<tr><td><b>' + escapeHtml(arDayName(ex.date)) + '</b> <span class="day-sub">' + escapeHtml(ex.date) + '</span>' + perTag + '</td><td>' + escapeHtml(ex.course) + movedBadge + '</td><td>' + escapeHtml(diffLabel(ex.difficulty) || ex.difficulty) + '</td><td><span class="badge ' + gapBadgeCls + '">' + gapTxt + sdTag + '</span></td><td>' + ex.target_days + ' ' + tr('يوم', 'd') + (ex.combined_same_day ? ' <span class="muted" style="font-size:11px;">' + tr('(فترتين)', '(2/day)') + '</span>' : '') + '</td></tr>';
      }).join('');

      var rankBannerHtml = '';
      if (curCase.stress_rank && curCase.total_evaluated_students) {
        var rNum = curCase.stress_rank;
        var rTot = curCase.total_evaluated_students;
        var moreCnt = curCase.more_pressured_count || 0;
        var morePct = curCase.more_pressured_pct || 0;
        var rankDesc = (moreCnt > 0)
          ? tr('جدولك أريح من ' + morePct + '% من الطلاب (' + moreCnt + ' طالبًا ضغطهم أعلى)', 'Easier than ' + morePct + '% of students (' + moreCnt + ' student(s) have higher pressure)')
          : tr('الأعلى ضغطًا في هذا الجدول (المرتبة الأولى في الضغط)', 'Highest pressure tier in this schedule');
        rankBannerHtml = '<div class="student-rank-banner">' +
          '<div><b>📊 ' + tr('ترتيب الضغط:', 'Stress Rank:') + '</b> #' + rNum + ' ' + tr('من أصل', 'of') + ' ' + rTot + ' · <span class="badge ' + (morePct >= 50 ? 'badge-green' : (morePct >= 20 ? 'badge-amber' : 'badge-red')) + '">' + rankDesc + '</span></div>' +
          '<div class="muted">' + tr('نقاط ضغط الطالب:', 'Student Pressure:') + ' <b>' + (curCase.student_penalty || 0) + '</b></div>' +
        '</div>';
      }
      var html = diffBannerHtml + rankBannerHtml + '<h4>' + tr('مواد الطالب مرتبة بالتاريخ ووقت المذاكرة قبل كل مادة', 'Student Courses by Date & Study Gaps') + '</h4>' +
        '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th><th>' + tr('المادة', 'Course') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('أيام المذاكرة قبلها', 'Study Days Before') + '</th><th>' + tr('المستهدف', 'Target') + '</th></tr>' + examRows + '</table>';

      // 2. Full schedule visual grid highlighting this student's courses
      if (curSched) {
        var byDate = buildByDateMap(curSched);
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
      if ($('stuDiffAfterBtn')) {
        $('stuDiffAfterBtn').onclick = function () {
          if (activeView !== 'after') { activeView = 'after'; renderStudentModalView(); }
        };
      }
      if ($('stuDiffBeforeBtn')) {
        $('stuDiffBeforeBtn').onclick = function () {
          if (activeView !== 'before') { activeView = 'before'; renderStudentModalView(); }
        };
      }
    }

    renderStudentModalView();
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
    wrap.innerHTML = '<details id="visCmpDetails" class="vis-cmp-box"' + (state.visCompareOpen === true ? ' open' : '') + '>' +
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
    if ($('refreshCompareBtn')) $('refreshCompareBtn').classList.toggle('hidden', !items.length);
    if (!items.length) { wrap.innerHTML = ''; $('visualCompareWrap').innerHTML = ''; return; }

    var pareto = computeParetoFlags(items);
    var minObj = Math.min.apply(null, items.map(function (x) { return x.data.objective_score !== undefined ? x.data.objective_score : Infinity; }));
    var maxQual = Math.max.apply(null, items.map(function (x) { return (x.data.valid !== false && x.data.global_quality_index !== undefined) ? x.data.global_quality_index : -1; }));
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
        '<td><b>' + escapeHtml(item.label) + '</b><button type="button" class="rename-btn" data-rename-cmp="' + idx + '" title="' + escapeHtml(tr('تعديل اسم الجدول', 'Rename schedule')) + '">✏️</button>' + (pareto[idx] && items.length > 1 ? ' <span class="badge badge-blue">Pareto</span>' : '') + '</td>' +
        '<td class="' + (d.objective_score === minObj ? 'best-cell' : '') + '"><b>' + objVal + '</b></td>' +
        '<td class="' + (d.valid !== false && d.global_quality_index === maxQual && maxQual >= 0 ? 'best-cell' : '') + '">' + (d.valid === false ? ('<span class="badge badge-red">' + tr('غير متاح', 'N/A') + '</span>') : ('<b>' + (d.global_quality_index !== undefined ? (d.global_quality_index + '%') : '—') + '</b>')) + '</td>' +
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

    var curFairPol = getCurrentFairnessPolicy();
    var cmpEvalBarHtml = '<div class="cmp-eval-bar">' +
      '<div class="cmp-eval-bar-group adv-only">' +
        '<label style="margin:0;display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;">' +
          '<span>⚖️ ' + tr('سياسة العدالة للتقييم:', 'Evaluation Fairness Policy:') + '</span>' +
          '<select id="cmpFairnessPolicy">' +
            '<option value="standard"' + (curFairPol === 'standard' ? ' selected' : '') + '>' + tr('عادية (+40 لكل تتالٍ إضافي)', 'Standard (+40 per extra consec.)') + '</option>' +
            '<option value="progressive"' + (curFairPol === 'progressive' ? ' selected' : '') + '>' + tr('تصاعدية (+100 للثاني، +300 للثالث+)', 'Progressive (+100 2nd, +300 3rd+)') + '</option>' +
            '<option value="off"' + (curFairPol === 'off' ? ' selected' : '') + '>' + tr('بدون عقوبة تكرار التتالي', 'No multi-consec penalty') + '</option>' +
          '</select>' +
        '</label>' +
      '</div>' +
      '<button type="button" id="cmpBoxRefreshBtn" style="background:#0369a1;color:#fff;">' + tr('🔄 تحديث التقييم بالإعدادات الحالية', '🔄 Refresh with Current Settings') + '</button>' +
    '</div>';

    wrap.innerHTML = '<div class="compare-box"><h3>' + tr('مقارنة الجداول', 'Schedule Comparison') + ' (' + items.length + ')</h3>' +
      cmpEvalBarHtml +
      '<p class="muted">' + tr('الخلايا الخضراء تمثل الأفضل في كل مقياس. شارة <b>الأمثل</b> تعني أنه لا يوجد جدول آخر يتفوق عليه في جميع المقاييس معًا.', 'Green cells mark the best value per metric. <b>Pareto</b> means no other schedule beats it on all metrics simultaneously.') + '</p>' +
      '<table><tr><th>' + tr('الجدول', 'Schedule') + '</th><th>' + tr('نقاط الضرر', 'Penalty Score') + '</th><th>' + tr('مؤشر الجودة العام', 'Global Quality') + '</th><th>' + tr('الضرر/طالب', 'Pen/Student') + '</th><th>' + tr('الأيام', 'Days') + '</th><th>' + tr('التعارضات', 'Conflicts') + '</th><th>' + tr('3+ متتالي', '3+ Consec') + '</th><th>' + tr('متعدد (2+2)', 'Multi (2+2)') + '</th><th>' + tr('طلاب متتالي', 'Consec Students') + '</th><th>' + tr('نقص الاستعداد', 'Shortfalls') + '</th><th>' + tr('متوسط المذاكرة', 'Avg Study Days') + '</th><th>' + tr('أقصى طلاب/يوم', 'Max Students/Day') + '</th><th>' + tr('إجراء', 'Action') + '</th></tr>' + rows + '</table></div>';

    if ($('cmpFairnessPolicy')) {
      $('cmpFairnessPolicy').onchange = function () {
        applyFairnessPolicy($('cmpFairnessPolicy').value);
        reEvaluateAllCompared();
      };
    }
    if ($('cmpBoxRefreshBtn')) {
      $('cmpBoxRefreshBtn').onclick = reEvaluateAllCompared;
    }
    wrap.querySelectorAll('[data-row-cmp]').forEach(function (trEl) {
      trEl.onclick = function (ev) {
        if (ev.target && ev.target.closest && (ev.target.closest('[data-rm-cmp]') || ev.target.closest('[data-rename-cmp]'))) return;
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
    wrap.querySelectorAll('[data-rename-cmp]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); var ri = Number(b.getAttribute('data-rename-cmp')), it = state.comparedSchedules[ri]; if (!it) return; var nn = prompt(tr('أدخل الاسم الجديد للجدول:', 'Enter new schedule name:'), it.label); if (nn !== null && nn.trim()) { it.label = nn.trim(); renderComparisonTable(); if (state.activeCompareIdx === ri) renderEvaluationDetail(it); } }; });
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
      var extraCls = (m[4] && m[4].cls) ? (' ' + m[4].cls) : '';
      if (m[4] && m[4].rawBody) {
        return '<div class="metric' + extraCls + '"><span class="metric-lbl"><span>' + m[0] + '</span>' + qIcon + '</span>' + m[1] + '</div>';
      }
      var subHtml = m[3] ? ('<span class="metric-sub">' + m[3] + '</span>') : '';
      return '<div class="metric' + extraCls + '"><span class="metric-lbl"><span>' + m[0] + '</span>' + qIcon + '</span><b>' + m[1] + '</b>' + subHtml + '</div>';
    }).join('') + '</div>';
  }

  function renderConflictStatusPill(conflictCount) {
    var cnt = Number(conflictCount) || 0;
    if (cnt === 0) {
      return '<span class="conf-status-pill conf-ok">✓ ' + tr('بلا تعارضات', '0 Conflicts') + '</span>';
    }
    return '<span class="conf-status-pill conf-bad">⚠️ ' + cnt + ' ' + tr('تعارض', 'conflict(s)') + '</span>';
  }

  function buildScheduleSummaryMetrics(ev, objOverride) {
    var objVal = (objOverride !== undefined && objOverride !== null) ? objOverride : (ev.objective_score !== undefined ? ev.objective_score : '—');
    var ppsSub = (ev.penalty_per_student !== undefined && ev.penalty_per_student !== null)
      ? (ev.penalty_per_student + ' ' + tr('/ طالب', '/ student'))
      : '';
    var qualVal = ev.valid === false
      ? tr('غير صالح', 'Invalid')
      : (ev.global_quality_index !== undefined ? (ev.global_quality_index + '%') : '—');
    var dateRangeSub = (ev.start_date || ev.end_date)
      ? ((ev.start_date || '—') + ' ← ' + (ev.end_date || '—'))
      : '';
    if (isEn() && (ev.start_date || ev.end_date)) {
      dateRangeSub = (ev.start_date || '—') + ' → ' + (ev.end_date || '—');
    }
    var avgGapStr = ev.average_full_study_days_between_exams === null || ev.average_full_study_days_between_exams === undefined
      ? '—'
      : ev.average_full_study_days_between_exams.toFixed(2);
    var prepSub = tr('نقص الاستعداد: ', 'Shortfalls: ') + (ev.difficulty_preparation_shortfalls || 0) +
      ' · ' + tr('متوسط: ', 'Avg: ') + avgGapStr + ' ' + tr('يوم', 'd');
    var c3 = Number(ev.students_with_3plus_consecutive_days) || 0;
    var multi2 = Number(ev.students_with_multi_consecutive_pairs) || 0;
    var consec2 = Number(ev.consecutive_student_count) || 0;
    var drillTip = escapeHtml(tr('اضغط لعرض قائمة الطلاب في هذه الفئة مرتبين حسب الضغط', 'Click to view students in this category sorted by pressure'));
    var consecPillsHtml =
      '<div class="mc-pills">' +
        '<button type="button" class="mc-pill mc-pill-btn ' + (c3 === 0 ? 'mc-ok' : 'mc-bad') + '" data-consec-drill="c3" title="' + drillTip + '">' + tr('3+ متتالي:', '3+ Consec:') + ' ' + c3 + '</button>' +
        '<button type="button" class="mc-pill mc-pill-btn" data-consec-drill="multi" title="' + drillTip + '">' + tr('متعدد (2+2):', 'Multi (2+2):') + ' ' + multi2 + '</button>' +
        '<button type="button" class="mc-pill mc-pill-btn" data-consec-drill="consec2" title="' + drillTip + '">' + tr('يومين متتاليين:', '2-Day Consec:') + ' ' + consec2 + '</button>' +
      '</div>';

    var cards = [
      [
        tr('نقاط الضرر', 'Penalty Score'),
        objVal,
        tr('مجموع العقوبات الحقيقية لجميع الطلاب (الأقل أفضل)، مع متوسط الضرر لكل طالب أسفلها.', 'Total unweighted discomfort across all students (lower is better), with per-student average below.'),
        ppsSub
      ],
      [
        tr('مؤشر الجودة النسبي', 'Relative Quality (GQI)'),
        qualVal,
        tr('مؤشر نسبي محافظ منسوب للحد الأعلى النظري W_max (يُعرض للجداول الصالحة فقط).', 'Conservative relative index against theoretical upper bound W_max (valid schedules only).')
      ],
      [
        tr('أيام الامتحانات', 'Exam Days'),
        (ev.scheduled_days || 0) + ' ' + tr('يومًا', 'days'),
        tr('عدد الأيام الفعلية التي تحتوي على امتحانات وتاريخ البداية والنهاية.', 'Distinct exam days and overall date span.'),
        dateRangeSub
      ],
      [
        tr('استيفاء وقت المذاكرة', 'Prep Time Met'),
        ev.prep_satisfaction_pct !== undefined ? (ev.prep_satisfaction_pct + '%') : '—',
        tr('نسبة الامتحانات المستوفية لأيام المذاكرة المستهدفة، مع عدد حالات النقص ومتوسط أيام المذاكرة بين الامتحانات.', '% of exams meeting target study days, plus shortfall count and average study gap.'),
        prepSub
      ],
      [
        tr('التتاليات (طلاب)', 'Consecutive Exams (Students)'),
        consecPillsHtml,
        tr('توزيع الطلاب الذين لديهم 3 أيام متتالية فأكثر، أو تتاليات متعددة (2+2)، أو امتحانان متتاليان مرة واحدة على الأقل.', 'Students with 3+ consecutive days, multiple consecutive pairs (2+2), or at least one back-to-back pair.'),
        null,
        { cls: 'metric-consec-card', rawBody: true }
      ]
    ];
    if (ev.two_period_mode_applied) {
      var sdCnt = ev.same_day_double_exam_students || 0;
      cards.push([
        tr('طلاب بامتحانين نفس اليوم', 'Same-Day Double Exams'),
        '<button type="button" class="metric-drill-link" data-consec-drill="sameday" title="' + drillTip + '">' + sdCnt + '</button>',
        tr('عدد الطلاب الذين لديهم امتحانان في فترتين مختلفتين في نفس اليوم (اضغط لعرضهم).', 'Students with two exams in different periods on the same day (click to inspect).')
      ]);
    }
    return cards;
  }

  function openConsecDrilldownModal(kind, ev, fullSchedule) {
    var allCases = (ev && (ev.all_student_cases || ev.worst_student_cases)) ? (ev.all_student_cases || ev.worst_student_cases) : [];
    var filtered = [];
    var title = '';
    var subtitle = '';
    if (kind === 'c3') {
      filtered = allCases.filter(function (c) { return (c.consecutive_exam_days || 0) >= 3; });
      title = tr('طلاب لديهم 3 أيام امتحانات متتالية فأكثر', 'Students with 3+ Consecutive Exam Days');
      subtitle = tr('مرتبون من الأعلى ضغطًا إلى الأقل — اضغط «عرض الجدول» لأي طالب لفحص جدوله البصري.', 'Sorted from highest to lowest pressure — click View to inspect any student timetable.');
    } else if (kind === 'multi') {
      filtered = allCases.filter(function (c) { return (c.consecutive_exam_pairs || 0) >= 2; });
      title = tr('طلاب لديهم تتاليات متعددة (2+2 فأكثر)', 'Students with Multiple Consecutive Pairs (2+2)');
      subtitle = tr('طلاب يتكرر لديهم تتالي يومين أكثر من مرة خلال الجدول (مرتبون حسب الضغط).', 'Students experiencing 2 or more back-to-back exam pairs (sorted by pressure).');
    } else if (kind === 'sameday') {
      filtered = allCases.filter(function (c) { return (c.same_day_double_pairs || 0) >= 1; });
      title = tr('طلاب لديهم امتحانان في نفس اليوم (فترتان)', 'Students with Same-Day Double Exams (2 Periods)');
      subtitle = tr('طلاب يمتحنون مادتين في فترتين مختلفتين في نفس اليوم (مرتبون حسب الضغط).', 'Students sitting two exams in different periods on the same day (sorted by pressure).');
    } else {
      filtered = allCases.filter(function (c) { return (c.consecutive_exam_pairs || 0) >= 1; });
      title = tr('طلاب لديهم امتحانان متتاليان (يومين ورا بعض)', 'Students with Back-to-Back Exams (2 Consecutive Days)');
      subtitle = tr('جميع الطلاب الذين لديهم تتالي يومين مرة واحدة على الأقل (مرتبون من الأعلى ضغطًا للأقل).', 'All students with at least one 0-day gap between exams (sorted by pressure).');
    }

    if (!filtered.length) {
      openInfoListModal(
        title,
        '<p class="success" style="margin:6px 0;">🎉 ' + escapeHtml(tr('ممتاز! لا يوجد أي طالب في هذه الفئة داخل هذا الجدول.', 'Great! No students fall into this category in this schedule.')) + '</p>',
        false
      );
      return;
    }

    var bodyHtml =
      '<p class="muted" style="margin:0 0 10px;">' + escapeHtml(subtitle) + ' <span class="badge badge-blue">' + filtered.length + ' ' + tr('طالبًا', 'student(s)') + '</span></p>' +
      renderWorstStudentsHtml(filtered, 'drillStudentSearch');
    openInfoListModal(title, bodyHtml, true);
    bindStudentTableInteractions('drillStudentSearch', $('infoListModalBody'), filtered, fullSchedule);
  }

  function bindConsecDrilldowns(containerEl, ev, fullSchedule) {
    if (!containerEl || !ev) return;
    containerEl.querySelectorAll('[data-consec-drill]').forEach(function (btn) { btn.onclick = function () { openConsecDrilldownModal(btn.getAttribute('data-consec-drill'), ev, fullSchedule); }; });
    containerEl.querySelectorAll('[data-open-damage-manual]').forEach(function (btn) { btn.onclick = function () { openDamageManualModal(); }; });
  }

  function renderImportSummary() {
    var box = $('importResult');
    if (!box) return;
    var info = state.importBannerState;
    if (!info) {
      if (!state.registrations || !Object.keys(state.registrations).length) return;
      info = { kind: state.isDemoMode ? 'demo' : 'restored' };
    }
    var regs = state.registrations || {};
    var sCnt = Object.keys(regs).length;
    var cCnt = (state.courses || []).length;
    var enrCnt = 0;
    Object.keys(regs).forEach(function (k) { enrCnt += (regs[k] || []).length; });
    var dupHtml = (info.kind === 'import' && info.duplicates !== undefined)
      ? ('<div class="metric">' + tr('صفوف مكررة تم تجاهلها', 'Duplicates Ignored') + '<b>' + info.duplicates + '</b></div>')
      : '';
    var gridHtml = '<div class="metric-grid">' +
      '<div class="metric">' + tr('الطلاب', 'Students') + '<b>' + sCnt + '</b></div>' +
      '<div class="metric">' + tr('المواد', 'Courses') + '<b>' + cCnt + '</b></div>' +
      '<div class="metric">' + tr('التسجيلات الفريدة', 'Unique Enrollments') + '<b>' + enrCnt + '</b></div>' +
      dupHtml +
    '</div>';
    if (info.kind === 'demo') {
      box.innerHTML = gridHtml + '<p class="success">✨ ' + escapeHtml(tr('تم تحميل البيانات التجريبية الواقعية بنجاح (جميع الأسماء والأكواد وهمية تمامًا).', 'Realistic anonymized demo dataset loaded successfully (all names and IDs are 100% synthetic).')) + '</p>';
    } else if (info.kind === 'restored') {
      box.innerHTML = gridHtml + '<p class="info-note">' + tr(
        '🔄 تم استرجاع جلستك النشطة تلقائيًا (تُحفظ لمدة 14 يومًا، ويمكنك مسحها في أي وقت من زر «💾 الإعدادات»).',
        '🔄 Your active session was automatically restored (saved for 14 days; clear anytime via "💾 Settings").'
      ) + '</p>';
    } else if (info.kind === 'import') {
      var notes = [];
      if (info.restoredCount > 0) notes.push(tr('تم استرجاع إعدادات ' + info.restoredCount + ' مادة محفوظة مسبقًا.', 'Restored saved settings for ' + info.restoredCount + ' course(s).'));
      if (info.extractedScheduleCount > 0) notes.push(tr('تم استخراج وتقييم الجدول المضمن تلقائيًا (' + info.extractedScheduleCount + ' مادة).', 'Automatically extracted & evaluated embedded schedule (' + info.extractedScheduleCount + ' courses).'));
      if (info.coursesWithoutDates && info.coursesWithoutDates.length) {
        notes.push(tr(
          'ملاحظة: توجد مواد بلا تاريخ امتحان ظاهر في الملف (' + info.coursesWithoutDates.join('، ') + ') وتم الإبقاء عليها كمواد امتحانية تحريرية افتراضيًا — يمكنك استبعاد غير التحريري منها يدويًا.',
          'Note: Courses without an exam date in the file (' + info.coursesWithoutDates.join(', ') + ') were kept as written exams by default — uncheck any non-written ones manually.'
        ));
      }
      box.innerHTML = gridHtml + '<p class="success">' + tr('تم الاستيراد بنجاح. ', 'Imported successfully. ') + escapeHtml(notes.join(' ')) + '</p>';
    } else if (info.kind === 'settings_loaded') {
      box.innerHTML = gridHtml + '<p class="success">' + tr('تم تحميل إعدادات المواد المحفوظة وتطبيقها بنجاح.', 'Saved course settings loaded and applied successfully.') + '</p>';
    } else if (info.kind === 'settings_saved') {
      box.innerHTML = gridHtml + '<p class="success">' + tr('تم حفظ إعدادات المواد وإعادة حساب التعارضات.', 'Course settings saved and conflicts rebuilt.') + '</p>';
    }
  }

  function syncDataPresenceUI() {
    var hasData = !!(state.registrations && Object.keys(state.registrations).length);
    if ($('studentManagerBar')) $('studentManagerBar').classList.toggle('hidden', !hasData);
    if ($('emptyDemoPromptWrap')) $('emptyDemoPromptWrap').classList.toggle('hidden', hasData);
    if ($('demoModeBanner')) $('demoModeBanner').classList.toggle('hidden', !state.isDemoMode);
  }
  function loadDemoDatasetIntoApp() {
    if (!window.DemoData || typeof window.DemoData.build !== 'function') return;
    var d = window.DemoData.build();
    state.isDemoMode = true; state.registrations = d.registrations; state.studentNames = d.student_names || {}; state.studentLevels = d.student_levels || {};
    state.courses = d.courses || []; state.courseCodes = d.course_codes || {}; state.examRequired = d.exam_required || {}; state.difficulties = d.difficulties || {};
    state.difficultyTargets = d.difficulty_targets || { easy: 1, medium: 2, hard: 3 }; state.courseTargets = d.course_targets || {};
    state.manualOverrides = []; state.titaniumLinks = []; state.courseDateConstraints = [];
    state.selectedSeniorIds = []; state.selectedSpecialIds = []; state.specialStudentWeights = {}; state.seniorStudentWeights = {}; state.seniorLevelWeights = {}; state.excludedLevelStudents = {};
    state.generatedResult = null; state.activeSolutionIdx = 0; state.comparedSchedules = []; state.activeCompareIdx = -1;
    state.originalImportSnapshot = { registrations: JSON.parse(JSON.stringify(d.registrations || {})), studentNames: Object.assign({}, d.student_names || {}), studentLevels: Object.assign({}, d.student_levels || {}), courses: (d.courses || []).slice() };
    syncTargetsToUI(); renderPriorityChips('senior'); renderPriorityChips('special'); populateSeniorLevelDropdown(); renderCourses(); renderConstraintPickers();
    var builtC = window.Core.buildConflicts(state.registrations, state.examRequired);
    state.conflicts = builtC.pairs.map(function (p) { return { course_a: p[0], course_b: p[1], shared_students: builtC.counts[p[0] + '\u0000' + p[1]] || 0 }; });
    state.lastConflictSummary = { totalCourses: builtC.courses.length, writtenCount: writtenCourses().length, regConflictCount: builtC.pairs.length, effConflictCount: state.conflicts.length };
    renderConflictReport(state.conflicts);
    var fxRad = document.querySelector('input[name="calMode"][value="fixed"]'); if (fxRad) fxRad.checked = true;
    syncCalendarModeUI(); if ($('start')) $('start').value = todayLocalIso(7); if ($('end')) $('end').value = todayLocalIso(32);
    state.holidays = []; renderHolidayList(); refreshVisualCalendarNow();
    state.importBannerState = { kind: 'demo' };
    renderImportSummary();
    if ($('courseSettings')) $('courseSettings').classList.remove('hidden');
    syncDataPresenceUI(); updateGenAccordionBadges();
  }
  function openDamageManualModal() {
    var modal = $('damageManualModal'), body = $('damageManualBody'), title = $('damageManualTitle'); if (!modal || !body) return;
    if (title) title.textContent = tr('📐 دليل حساب نقاط الضرر', '📐 Damage Calculation Manual');
    if (!isEn()) {
      body.innerHTML =
        '<div class="dmg-section info-note" style="margin-top:0;"><b>الفكرة في سطرين:</b> كلما كان لدى الطالب وقت مذاكرة كافٍ قبل كل امتحان، كانت نقاط ضرره <b>0</b>. تبدأ النقاط في الزيادة فقط عند وجود <b>امتحانين ورا بعض (0 يوم راحة)</b>، أو <b>نقص أيام مذاكرة عن هدف المادة</b>، أو <b>امتحانين في نفس اليوم</b>. ولهذا فإن <b>الرقم الأقل يعني جدولًا أريح للطلاب</b>.</div>' +
        '<div class="dmg-section"><h4>1. كيف تُحسب نقاط الضرر لكل طالب؟</h4><table class="dmg-table"><thead><tr><th>الموقف</th><th>النقاط المُضافة</th><th>مثال سريع</th></tr></thead><tbody>' +
        '<tr><td><b>يومان متتاليان (0 يوم راحة بين امتحانين)</b></td><td><code>15 + 10 × هدف المادة الثانية</code></td><td>قبل مادة سهلة (هدف 1) = <b>25</b> · متوسطة (هدف 2) = <b>35</b> · صعبة (هدف 3) = <b>45</b></td></tr>' +
        '<tr><td><b>نقص أيام مذاكرة (يوجد يوم راحة فأكثر لكنه أقل من الهدف)</b></td><td><code>(الهدف − الأيام الفعلية)²</code></td><td>ناقص يوم واحد = <b>1</b> · ناقص يومين = <b>4</b> · ناقص 3 أيام = <b>9</b></td></tr>' +
        '<tr><td><b>تكرار التتالي لنفس الطالب (4 مواد فأكثر)</b></td><td>الوضع العادي: <code>+40</code> لكل تتالٍ إضافي<br>الوضع التصاعدي: <code>+100</code> للثاني، <code>+300</code> للثالث+</td><td>عقوبة عدالة لمنع تكديس التتاليات على نفس الطالب</td></tr>' +
        '<tr><td><b>3 أيام امتحانات متتالية فأكثر</b></td><td>الوضع الصارم (الافتراضي): ممنوع تمامًا (0 طلاب)<br>الوضع المرن: <code>+250</code> لكل سلسلة</td><td>الافتراضي يضمن عدم وجود أي طالب بـ 3 امتحانات ورا بعض</td></tr></tbody></table></div>' +
        '<div class="dmg-section"><h4>2. نقاط الفترتين في نفس اليوم (الضرر الظاهر مقابل أرقام توجيه المحرك)</h4>' +
        '<p class="muted" style="margin:0 0 8px;">يرتّب المحرك أزواج نفس اليوم بصرامة من الأسهل للأصعب: <b>سهل+سهل ← سهل+متوسط ← سهل+صعب ← متوسط+متوسط ← متوسط+صعب ← صعب+صعب</b>. كما يعامل يوم الفترتين كمادة صعبة في وقت المذاكرة قبله (<b>3 أيام</b> لـ سهل+سهل، و<b>4 أيام</b> لباقي الأزواج) وتُضاف عقوبة أي نقص في المذاكرة قبل هذا اليوم تلقائيًا.</p>' +
        '<div class="preview-wrap"><table class="dmg-table"><thead><tr><th>الزوج في نفس اليوم</th><th>الضرر الظاهر للطالب</th><th>توجيه طوارئ</th><th>توجيه متوازن</th><th>توجيه مرن</th><th>وضع واقعي (مطابق للظاهر)</th></tr></thead><tbody>' +
        '<tr><td><b>سهل + سهل</b></td><td><b>+30</b></td><td>500</td><td>250</td><td>100</td><td><b>30</b></td></tr><tr><td><b>سهل + متوسط</b></td><td><b>+45</b></td><td>750</td><td>400</td><td>150</td><td><b>45</b></td></tr><tr><td><b>سهل + صعب</b></td><td><b>+65</b></td><td>1100</td><td>600</td><td>240</td><td><b>65</b></td></tr><tr><td><b>متوسط + متوسط</b></td><td><b>+80</b></td><td>1400</td><td>750</td><td>300</td><td><b>80</b></td></tr><tr><td><b>متوسط + صعب</b></td><td><b>+110</b></td><td>2000</td><td>1100</td><td>450</td><td><b>110</b></td></tr><tr><td><b>صعب + صعب</b></td><td><b>+150</b></td><td>3000</td><td>1600</td><td>700</td><td><b>150</b></td></tr></tbody></table></div></div>' +
        '<div class="dmg-section info-note" style="margin:0;"><b>3. لماذا تختلف أرقام «التوجيه الداخلي» عن «الضرر الظاهر»؟</b><br>الأرقام الكبيرة في أوضاع الطوارئ/المتوازن/المرن (مثل <code>500/750</code>) أو أوزان الخريجين (<code>2×–100×</code>) تُستخدم <b>داخليًا فقط</b> كفرامل لتوجيه المحرك أثناء البحث. أما بطاقة <b>«نقاط الضرر»</b> ومؤشر الجودة <b>GQI</b> الظاهران لك فيُحسبان دائمًا على عمود <b>«الضرر الظاهر»</b> ليبقى المقياس موحّدًا وعادلًا، ويتطابق الفرق في البطاقة 100% مع نافذة «أثر التعديل».</div>';
    } else {
      body.innerHTML =
        '<div class="dmg-section info-note" style="margin-top:0;"><b>The core idea:</b> When a student has enough study days before every exam, their penalty is <b>0</b>. Points are added only for <b>back-to-back exams (0 study days)</b>, <b>study-day shortfalls</b>, or <b>two exams on the same day</b>. <b>Lower score = easier schedule.</b></div>' +
        '<div class="dmg-section"><h4>1. Per-Student Study Gap &amp; Consecutive Penalties</h4><table class="dmg-table"><thead><tr><th>Situation</th><th>Points Added</th><th>Example</th></tr></thead><tbody>' +
        '<tr><td><b>Back-to-Back (0 study days)</b></td><td><code>15 + 10 × target</code></td><td>Before Easy (1d) = <b>25</b> · Medium (2d) = <b>35</b> · Hard (3d) = <b>45</b></td></tr>' +
        '<tr><td><b>Study Shortfall (gap ≥ 1)</b></td><td><code>(target − gap)²</code></td><td>1d short = <b>1</b> · 2d short = <b>4</b> · 3d short = <b>9</b></td></tr>' +
        '<tr><td><b>Repeated Consecutives (4+ exams)</b></td><td>Standard: <code>+40</code> / extra pair<br>Progressive: <code>+100</code> (2nd), <code>+300</code> (3rd+)</td><td>Fairness penalty to spread streaks across students</td></tr>' +
        '<tr><td><b>3+ Consecutive Exam Days</b></td><td>Hard (default): Strictly 0<br>Soft: <code>+250</code> / streak</td><td>Default Hard mode guarantees 0 students with 3+ streaks</td></tr></tbody></table></div>' +
        '<div class="dmg-section"><h4>2. Two-Period Same-Day Scores (Visible Pressure vs. Internal Steering)</h4>' +
        '<p class="muted" style="margin:0 0 8px;">Strict ladder: <b>Easy+Easy → Easy+Medium → Easy+Hard → Medium+Medium → Medium+Hard → Hard+Hard</b>. A double-exam day also requires <b>3 study days</b> before it for Easy+Easy (or <b>4 days</b> for other pairs), with any prep shortfall added automatically.</p>' +
        '<div class="preview-wrap"><table class="dmg-table"><thead><tr><th>Same-Day Pair</th><th>Visible Penalty</th><th>Emergency</th><th>Balanced</th><th>Flexible</th><th>Realistic (Exact Match)</th></tr></thead><tbody>' +
        '<tr><td><b>Easy + Easy</b></td><td><b>+30</b></td><td>500</td><td>250</td><td>100</td><td><b>30</b></td></tr><tr><td><b>Easy + Medium</b></td><td><b>+45</b></td><td>750</td><td>400</td><td>150</td><td><b>45</b></td></tr><tr><td><b>Easy + Hard</b></td><td><b>+65</b></td><td>1100</td><td>600</td><td>240</td><td><b>65</b></td></tr><tr><td><b>Medium + Medium</b></td><td><b>+80</b></td><td>1400</td><td>750</td><td>300</td><td><b>80</b></td></tr><tr><td><b>Medium + Hard</b></td><td><b>+110</b></td><td>2000</td><td>1100</td><td>450</td><td><b>110</b></td></tr><tr><td><b>Hard + Hard</b></td><td><b>+150</b></td><td>3000</td><td>1600</td><td>700</td><td><b>150</b></td></tr></tbody></table></div></div>' +
        '<div class="dmg-section info-note" style="margin:0;"><b>3. Internal Steering vs. Visible Score</b><br>Large deterrence values (<code>500/750</code>) and student priority weights (<code>2×–100×</code>) act strictly inside the solver. Displayed <b>Penalty Score</b> and <b>GQI</b> always use the unified Visible Penalty column so schedules compare fairly and top-card deltas match Edit Impact 100%.</div>';
    }
    modal.classList.remove('hidden');
  }
  if ($('closeDamageManualModal') && $('damageManualModal')) { $('closeDamageManualModal').onclick = function () { $('damageManualModal').classList.add('hidden'); }; $('damageManualModal').onclick = function (e) { if (e.target === $('damageManualModal')) $('damageManualModal').classList.add('hidden'); }; }

  function renderTableSearchHtml(prefix) { return '<div class="tbl-search-wrap" id="' + prefix + 'TblSearchWrap"><button type="button" id="' + prefix + 'TblSearchBtn" class="tbl-search-btn" title="' + escapeHtml(tr('بحث سريع عن مادة في الجدول وتحديدها (اختصار /)', 'Quick find & highlight a course (shortcut /)')) + '">🔍 ' + escapeHtml(tr('بحث عن مادة', 'Find Course')) + '</button><div class="tbl-search-box hidden" id="' + prefix + 'TblSearchBox"><input type="text" id="' + prefix + 'TblSearchInput" class="tbl-search-input" autocomplete="off" placeholder="' + escapeHtml(tr('اكتب اسم أو كود المادة...', 'Type course name or code...')) + '"><button type="button" id="' + prefix + 'TblSearchClose" class="impact-close-btn" title="' + escapeHtml(tr('إغلاق', 'Close')) + '">×</button><div class="tbl-search-dd hidden" id="' + prefix + 'TblSearchDd"></div></div></div>'; }
  function jumpToCoursePill(containerEl, pillAttr, courseName) { if (!containerEl || !courseName) return; var pills = containerEl.querySelectorAll('[' + pillAttr + ']'), target = null; for (var i = 0; i < pills.length; i++) if (pills[i].getAttribute(pillAttr) === courseName) { target = pills[i]; break; } if (!target) return; if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' }); containerEl.querySelectorAll('.course-pill.search-hit').forEach(function (el) { el.classList.remove('search-hit'); }); target.classList.add('search-hit'); setTimeout(function () { target.classList.remove('search-hit'); }, 2400); if (!target.classList.contains('hover-source')) target.click(); }
  function bindTableSearch(containerEl, prefix, scheduleObj, pillAttr) {
    var wrap = $(prefix + 'TblSearchWrap'), btn = $(prefix + 'TblSearchBtn'), box = $(prefix + 'TblSearchBox'), inp = $(prefix + 'TblSearchInput'), clsBtn = $(prefix + 'TblSearchClose'), dd = $(prefix + 'TblSearchDd'); if (!wrap || !btn || !box || !inp || !dd) return;
    var allCourses = Object.keys(scheduleObj || {}).sort();
    function openBox() { btn.classList.add('hidden'); box.classList.remove('hidden'); inp.value = ''; renderDd(''); setTimeout(function () { inp.focus(); }, 10); }
    function closeBox() { box.classList.add('hidden'); dd.classList.add('hidden'); btn.classList.remove('hidden'); }
    function renderDd(q) {
      var ql = String(q || '').trim().toLowerCase(), matches = allCourses.filter(function (c) { if (!ql) return true; var code = (state.courseCodes && state.courseCodes[c]) ? String(state.courseCodes[c]).toLowerCase() : ''; return c.toLowerCase().indexOf(ql) >= 0 || (code && code.indexOf(ql) >= 0); }).slice(0, 12);
      dd.innerHTML = matches.length ? matches.map(function (c) { return '<button type="button" class="tbl-search-item" data-ts-pick="' + escapeHtml(c) + '"><span>' + escapeHtml(c) + '</span><span class="muted" style="font-size:11.5px;">' + escapeHtml(stripSlotDate(scheduleObj[c] || '')) + '</span></button>'; }).join('') : ('<div class="cb-empty">' + escapeHtml(tr('لا توجد مادة مطابقة', 'No matching course')) + '</div>');
      dd.querySelectorAll('[data-ts-pick]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); closeBox(); jumpToCoursePill(containerEl, pillAttr, b.getAttribute('data-ts-pick')); }; });
      dd.classList.remove('hidden');
    }
    btn.onclick = function (ev) { ev.stopPropagation(); openBox(); }; box.onclick = function (ev) { ev.stopPropagation(); };
    if (clsBtn) clsBtn.onclick = function (ev) { ev.stopPropagation(); closeBox(); };
    inp.oninput = function () { renderDd(inp.value); };
    inp.onkeydown = function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); closeBox(); } else if (ev.key === 'Enter') { ev.preventDefault(); var first = dd.querySelector('[data-ts-pick]'); if (first) first.click(); } };
    if (containerEl._tblSearchDocClick) document.removeEventListener('click', containerEl._tblSearchDocClick);
    containerEl._tblSearchDocClick = function (ev) { if (box.classList.contains('hidden')) return; if (ev.target && wrap.contains(ev.target)) return; closeBox(); };
    document.addEventListener('click', containerEl._tblSearchDocClick);
    if (containerEl._slashSearchHandler) document.removeEventListener('keydown', containerEl._slashSearchHandler);
    containerEl._slashSearchHandler = function (ev) { if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return; var tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : ''; if (tag === 'input' || tag === 'textarea' || tag === 'select' || containerEl.offsetParent === null) return; ev.preventDefault(); openBox(); };
    document.addEventListener('keydown', containerEl._slashSearchHandler);
  }
  function computeCourseBreakdown(ev) {
    var consecMap = {}, shortMap = {}; if (!ev) return { consec: [], shortfalls: [], consecCounts: {}, shortCounts: {} };
    (ev.all_student_cases || ev.worst_student_cases || []).forEach(function (sc) {
      var exams = sc.exams || [];
      for (var i = 0; i < exams.length; i++) {
        var ex = exams[i];
        if (ex.gap_before === 0) {
          if (!consecMap[ex.course]) consecMap[ex.course] = { course: ex.course, difficulty: ex.difficulty, students: [], prevCourses: {} };
          consecMap[ex.course].students.push(sc);
          var prevDayOrd = null; for (var p = i - 1; p >= 0; p--) if (exams[p].ord < ex.ord) { prevDayOrd = exams[p].ord; break; }
          if (prevDayOrd !== null) for (var p2 = i - 1; p2 >= 0; p2--) if (exams[p2].ord === prevDayOrd) consecMap[ex.course].prevCourses[exams[p2].course] = (consecMap[ex.course].prevCourses[exams[p2].course] || 0) + 1;
        }
        if (ex.gap_before !== null && ex.gap_before < ex.target_days) {
          if (!shortMap[ex.course]) shortMap[ex.course] = { course: ex.course, difficulty: ex.difficulty, students: [], gapSum: 0, target: ex.target_days };
          shortMap[ex.course].students.push(sc); shortMap[ex.course].gapSum += ex.gap_before;
        }
      }
    });
    var consecList = Object.keys(consecMap).map(function (c) { var r = consecMap[c]; return { course: c, difficulty: r.difficulty, count: r.students.length, students: r.students, prevCourses: r.prevCourses }; }).sort(function (a, b) { return b.count - a.count || a.course.localeCompare(b.course); });
    var shortList = Object.keys(shortMap).map(function (c) { var r = shortMap[c]; return { course: c, difficulty: r.difficulty, count: r.students.length, students: r.students, avgGap: r.students.length ? (r.gapSum / r.students.length) : 0, target: r.target }; }).sort(function (a, b) { return b.count - a.count || a.course.localeCompare(b.course); });
    var cCounts = {}, sCounts = {}; consecList.forEach(function (x) { cCounts[x.course] = x.count; }); shortList.forEach(function (x) { sCounts[x.course] = x.count; });
    return { consec: consecList, shortfalls: shortList, consecCounts: cCounts, shortCounts: sCounts };
  }
  function renderCourseBreakdownHtml(ev, prevEv, prefix) {
    var bd = computeCourseBreakdown(ev), prevBd = prevEv ? computeCourseBreakdown(prevEv) : null;
    function diffBadge(d) { return '<span class="badge ' + (d === 'hard' ? 'badge-red' : (d === 'medium' ? 'badge-amber' : 'badge-green')) + '">' + escapeHtml(diffLabel(d)) + '</span>'; }
    function deltaHtml(cur, prev) { if (prev === undefined || prev === null || cur === prev) return ''; var d = cur - prev; return ' <span class="badge ' + (d > 0 ? 'badge-red' : 'badge-green') + '">(' + (d > 0 ? '+' : '') + d + ')</span>'; }
    var consecRows = bd.consec.length ? ('<table><thead><tr><th>' + tr('المادة (0 يوم مذاكرة قبلها)', 'Course (0d before)') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('الطلاب', 'Students') + '</th><th>' + tr('جايين من مادة', 'Preceded By') + '</th><th>' + tr('عرض', 'View') + '</th></tr></thead><tbody>' + bd.consec.map(function (x, i) { var prevTop = Object.keys(x.prevCourses).sort(function (a, b) { return x.prevCourses[b] - x.prevCourses[a]; }).slice(0, 3).map(function (pc) { return escapeHtml(pc) + ' (' + x.prevCourses[pc] + ')'; }).join(' · '); return '<tr><td><button type="button" class="bd-course-link" data-bd-jump="' + escapeHtml(x.course) + '">' + escapeHtml(x.course) + '</button></td><td>' + diffBadge(x.difficulty) + '</td><td><b>' + x.count + '</b>' + deltaHtml(x.count, prevBd ? (prevBd.consecCounts[x.course] || 0) : null) + '</td><td class="muted" style="font-size:12px;">' + (prevTop || '—') + '</td><td><button type="button" class="link-count-btn" data-bd-studs="consec:' + i + '">' + tr('عرض الطلاب', 'Students') + '</button></td></tr>'; }).join('') + '</tbody></table>') : '<p class="success" style="margin:6px 0;">🎉 ' + tr('لا توجد أي مواد عليها تتالي (0 يوم مذاكرة).', 'No courses have back-to-back (0-day) exams.') + '</p>';
    var shortRows = bd.shortfalls.length ? ('<table><thead><tr><th>' + tr('المادة', 'Course') + '</th><th>' + tr('الصعوبة', 'Difficulty') + '</th><th>' + tr('طلاب بنقص مذاكرة', 'Affected') + '</th><th>' + tr('المتوسط / الهدف', 'Avg / Target') + '</th><th>' + tr('عرض', 'View') + '</th></tr></thead><tbody>' + bd.shortfalls.map(function (x, i) { return '<tr><td><button type="button" class="bd-course-link" data-bd-jump="' + escapeHtml(x.course) + '">' + escapeHtml(x.course) + '</button></td><td>' + diffBadge(x.difficulty) + '</td><td><b>' + x.count + '</b>' + deltaHtml(x.count, prevBd ? (prevBd.shortCounts[x.course] || 0) : null) + '</td><td>' + x.avgGap.toFixed(1) + ' ' + tr('من أصل', 'of') + ' <b>' + x.target + '</b> ' + tr('يوم', 'd') + '</td><td><button type="button" class="link-count-btn" data-bd-studs="short:' + i + '">' + tr('عرض الطلاب', 'Students') + '</button></td></tr>'; }).join('') + '</tbody></table>') : '<p class="success" style="margin:6px 0;">🎉 ' + tr('جميع المواد مستوفية لأيام المذاكرة المستهدفة.', 'All courses meet their target study days.') + '</p>';
    return '<details class="breakdown-acc" id="' + prefix + 'BreakdownAcc"><summary><span>📊 ' + tr('تفصيل التتاليات ونقص المذاكرة حسب المادة', 'Consecutive & Study Shortfall Breakdown by Course') + '</span><span class="bd-sum-right"><span class="acc-live-badge">' + tr('تتالي: ', 'Consec: ') + bd.consec.length + ' · ' + tr('نقص: ', 'Shortfall: ') + bd.shortfalls.length + '</span><span class="bd-sum-cta">' + tr('عرض التفاصيل', 'Expand') + ' <span class="bd-chevron">▾</span></span></span></summary><div class="breakdown-acc-body"><div class="bd-tabs"><button type="button" id="' + prefix + 'BdTabConsec" class="active">' + tr('تتالي (0 يوم)', 'Back-to-Back (0d)') + ' (' + bd.consec.length + ')</button><button type="button" id="' + prefix + 'BdTabShort">' + tr('نقص أيام مذاكرة', 'Study Shortfalls') + ' (' + bd.shortfalls.length + ')</button></div><div id="' + prefix + 'BdPaneConsec" style="max-height:320px;overflow-y:auto;">' + consecRows + '</div><div id="' + prefix + 'BdPaneShort" class="hidden" style="max-height:320px;overflow-y:auto;">' + shortRows + '</div></div></details>';
  }
  function bindCourseBreakdown(containerEl, ev, fullSchedule, prefix, pillAttr) {
    var acc = $(prefix + 'BreakdownAcc'); if (!acc || !ev) return;
    var bd = computeCourseBreakdown(ev), tCon = $(prefix + 'BdTabConsec'), tSh = $(prefix + 'BdTabShort'), pCon = $(prefix + 'BdPaneConsec'), pSh = $(prefix + 'BdPaneShort');
    function sw(w) { if (!tCon || !tSh) return; var s = w === 'short'; tCon.classList.toggle('active', !s); tSh.classList.toggle('active', s); pCon.classList.toggle('hidden', s); pSh.classList.toggle('hidden', !s); }
    if (tCon) tCon.onclick = function () { sw('consec'); }; if (tSh) tSh.onclick = function () { sw('short'); };
    acc.querySelectorAll('[data-bd-jump]').forEach(function (b) { b.onclick = function () { jumpToCoursePill(containerEl, pillAttr, b.getAttribute('data-bd-jump')); }; });
    acc.querySelectorAll('[data-bd-studs]').forEach(function (b) { b.onclick = function () { var pts = b.getAttribute('data-bd-studs').split(':'), list = pts[0] === 'short' ? bd.shortfalls : bd.consec, it = list[Number(pts[1])]; if (!it) return; openInfoListModal((pts[0] === 'short' ? tr('طلاب بنقص مذاكرة قبل: ', 'Shortfall before: ') : tr('طلاب بتتالي (0 يوم) قبل: ', 'Back-to-back before: ')) + it.course, '<p class="muted" style="margin:0 0 10px;">' + escapeHtml(tr('إجمالي الطلاب المتأثرين: ', 'Affected students: ')) + '<b>' + it.students.length + '</b></p>' + renderWorstStudentsHtml(it.students, 'bdStudSearch'), true); bindStudentTableInteractions('bdStudSearch', $('infoListModalBody'), it.students, fullSchedule); }; });
  }
  function summarizeScheduleIssues(ev) {
    if (!ev || ev.valid) return []; var reasons = [];
    if (ev.conflict_pair_count > 0) reasons.push(tr(ev.conflict_pair_count + ' تعارضات', ev.conflict_pair_count + ' conflict(s)'));
    var missC = new Set((ev.missing_course_registrations || []).map(function (m) { return m.course; }));
    if (missC.size > 0) reasons.push(tr(missC.size + ' مادة غير مجدولة', missC.size + ' unscheduled course(s)'));
    if (ev.hard_c3_violated) reasons.push(tr('مخالفة 3+ متتالي (' + ev.students_with_3plus_consecutive_days + ' طالب)', 'Hard 3+ consec (' + ev.students_with_3plus_consecutive_days + ')'));
    if (ev.days_exceeding_capacity && ev.days_exceeding_capacity.length) reasons.push(tr('تجاوز السعة (' + ev.days_exceeding_capacity.length + ' يوم)', 'Capacity exceeded (' + ev.days_exceeding_capacity.length + ')'));
    if (ev.titanium_violations && ev.titanium_violations.length) reasons.push(tr('مخالفة مجموعة نفس اليوم (' + ev.titanium_violations.length + ')', 'Same-day group violation (' + ev.titanium_violations.length + ')'));
    if (ev.date_constraint_violations && ev.date_constraint_violations.length) reasons.push(tr('مخالفة قيود أيام (' + ev.date_constraint_violations.length + ')', 'Date constraint violation (' + ev.date_constraint_violations.length + ')'));
    return reasons;
  }
  function syncAfterRegistrationMutation(alertEl) {
    if (!state.registrations) return;
    var courseSet = new Set(state.courses || []);
    Object.keys(state.registrations).forEach(function (sid) { (state.registrations[sid] || []).forEach(function (c) { if (c) { courseSet.add(c); if (state.examRequired[c] === undefined) state.examRequired[c] = true; if (!state.difficulties[c]) state.difficulties[c] = 'medium'; } }); });
    state.courses = Array.from(courseSet).sort(); renderCourses(); renderConstraintPickers(); populateSeniorLevelDropdown();
    var builtC = window.Core.buildConflicts(state.registrations, state.examRequired), ovR = window.Core.applyManualConflictOverrides(builtC.pairs, state.manualOverrides || []);
    state.conflicts = ovR.finalPairs.map(function (p) { return { course_a: p[0], course_b: p[1], shared_students: builtC.counts[p[0] + '\u0000' + p[1]] || 0 }; });
    state.lastConflictSummary = { totalCourses: builtC.courses.length, writtenCount: writtenCourses().length, regConflictCount: builtC.pairs.length, effConflictCount: state.conflicts.length };
    renderConflictReport(state.conflicts);
    var invalidSchedules = [];
    if (state.comparedSchedules && state.comparedSchedules.length) { reEvaluateAllCompared(); state.comparedSchedules.forEach(function (it) { var r = summarizeScheduleIssues(it.data); if (r.length) invalidSchedules.push(it.label + ': ' + r.join('، ')); }); }
    if (state.generatedResult && state.generatedResult.solutions && state.generatedResult.solutions.length) {
      readTargetsFromUI();
      state.generatedResult.solutions.forEach(function (sol) { sol.evaluation = window.Core.evaluateSchedule(sol.schedule, state.registrations, state.difficulties, state.examRequired, getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(sol.schedule) })); var r = summarizeScheduleIssues(sol.evaluation); if (r.length) invalidSchedules.push((sol.custom_label || (tr('البديل #', 'Option #') + sol.solution_index)) + ': ' + r.join('، ')); });
      renderGeneratedSolutions();
    }
    if (typeof persistActiveSession === 'function') persistActiveSession();
    if (alertEl) alertEl.innerHTML = invalidSchedules.length ? ('<div class="conflict-alert" style="margin:8px 0;">⚠️ ' + escapeHtml(tr('تنبيه: أصبحت الجداول المفتوحة التالية غير مستوفية للقيود بعد التعديل:', 'Alert: Open schedule(s) now have constraint violations:')) + '<br>' + invalidSchedules.map(escapeHtml).join('<br>') + '</div>') : ('<div class="success" style="margin:8px 0;">✓ ' + escapeHtml(tr('تم حفظ التعديلات وإعادة حساب التعارضات وتحديث جميع الجداول المفتوحة (جميعها مستوفية للقيود).', 'Changes saved; conflicts rebuilt & all open schedules remain valid.')) + '</div>');
  }

  var activeStudentManagerCloseHandler = null;
  function openStudentManagerModal() {
    var modal = $('studentManagerModal'), body = $('studentManagerBody'), title = $('studentManagerTitle'); if (!modal || !body) return;
    if (!state.registrations) { alert(tr('استورد بيانات الطلاب أولًا.', 'Please import student registrations first.')); return; }
    if (title) title.textContent = tr('👥 إدارة تسجيلات الطلاب والمستويات', '👥 Manage Student Registrations & Levels');
    function cloneRegsMap(src) { var out = {}; Object.keys(src || {}).forEach(function (k) { out[k] = (src[k] || []).slice().sort(); }); return out; }
    var activeTab = 'regs', selectedSid = '', draftRegs = cloneRegsMap(state.registrations), draftNames = Object.assign({}, state.studentNames || {}), draftLevels = Object.assign({}, state.studentLevels || {});
    var regsUndoStack = [], regsRedoStack = [], regsDirty = false, levelsUndoStack = [], levelsRedoStack = [], levelsDirty = false, customLevelsPool = [], checkedLevelSids = new Set(), lvlFilterText = '', lvlFilterCourse = '', lvlFilterEmptyOnly = false, pendingGuardAction = null, lastAlertHtml = '';

    function getDynamicLevelsList() { var lvlSet = new Set(); Object.keys(draftLevels || {}).forEach(function (sid) { if (draftRegs[sid]) { var v = String(draftLevels[sid] || '').trim(); if (v) lvlSet.add(v); } }); (customLevelsPool || []).forEach(function (v) { var s = String(v || '').trim(); if (s) lvlSet.add(s); }); if (!lvlSet.size) return isEn() ? ['Level 1','Level 2','Level 3','Level 4'] : ['الأول','الثاني','الثالث','الرابع']; return Array.from(lvlSet).sort(function (a, b) { var ra = levelSortRank(a), rb = levelSortRank(b); return ra !== rb ? (ra - rb) : a.localeCompare(b, 'ar', { numeric: true }); }); }
    function getAssignedLevelCounts() { var counts = {}; Object.keys(draftLevels || {}).forEach(function (sid) { if (draftRegs[sid]) { var v = String(draftLevels[sid] || '').trim(); if (v) counts[v] = (counts[v] || 0) + 1; } }); (customLevelsPool || []).forEach(function (v) { var s = String(v || '').trim(); if (s && counts[s] === undefined) counts[s] = 0; }); return counts; }
    function buildLevelOptionsHtml(levelsArr, currentVal, isBulkSelect) { var cur = String(currentVal || '').trim(), html = ''; if (isBulkSelect) html += '<option value="__NONE__"' + (cur === '__NONE__' ? ' selected' : '') + '>' + escapeHtml(tr('— اختر المستوى —', '— Choose Level —')) + '</option><option value=""' + (cur === '' ? ' selected' : '') + '>' + escapeHtml(tr('— بدون مستوى (مسح) —', '— Clear Level —')) + '</option>'; else html += '<option value=""' + (cur === '' ? ' selected' : '') + '>' + escapeHtml(tr('— بدون مستوى —', '— No Level —')) + '</option>'; levelsArr.forEach(function (lv) { html += '<option value="' + escapeHtml(lv) + '"' + (cur === lv ? ' selected' : '') + '>' + escapeHtml(lv) + '</option>'; }); html += '<option value="__CUSTOM__">' + escapeHtml(tr('➕ إضافة مستوى جديد...', '➕ Add custom level...')) + '</option>'; return html; }
    function promptForCustomLevel() { var raw = prompt(tr('أدخل اسم المستوى الجديد (مثال: إعدادي، الخامس، السادس، السابع، امتياز):', 'Enter new level name (e.g., Prep, Level 5, Level 6, Level 7):')); if (raw === null) return null; var cleaned = String(raw).trim(); if (!cleaned) return null; if (customLevelsPool.indexOf(cleaned) < 0) customLevelsPool.push(cleaned); return cleaned; }
    function recomputeRegsDirty() { var origR = state.registrations || {}, origN = state.studentNames || {}, origL = state.studentLevels || {}, kOrig = Object.keys(origR).sort(), kDraft = Object.keys(draftRegs).sort(); if (kOrig.length !== kDraft.length) { regsDirty = true; return; } for (var i = 0; i < kOrig.length; i++) { var sid = kOrig[i]; if (sid !== kDraft[i]) { regsDirty = true; return; } var a = (origR[sid] || []).slice().sort(), b = (draftRegs[sid] || []).slice().sort(); if (a.length !== b.length) { regsDirty = true; return; } for (var j = 0; j < a.length; j++) if (a[j] !== b[j]) { regsDirty = true; return; } if (String(origN[sid] || '').trim() !== String(draftNames[sid] || '').trim()) { regsDirty = true; return; } if (!levelsDirty && String(origL[sid] || '').trim() !== String(draftLevels[sid] || '').trim()) { regsDirty = true; return; } } regsDirty = false; }
    function recomputeLevelsDirty() { var orig = state.studentLevels || {}, allKeys = new Set(Object.keys(orig).concat(Object.keys(draftLevels || {}))), diff = false; allKeys.forEach(function (sid) { if (draftRegs[sid] && String(orig[sid] || '').trim() !== String((draftLevels && draftLevels[sid]) || '').trim()) diff = true; }); levelsDirty = diff; }
    function pushRegsSnapshot() { regsUndoStack.push({ regs: cloneRegsMap(draftRegs), names: Object.assign({}, draftNames), levels: Object.assign({}, draftLevels), selectedSid: selectedSid }); if (regsUndoStack.length > 40) regsUndoStack.shift(); regsRedoStack = []; }
    function pushLevelsSnapshot() { levelsUndoStack.push({ levels: Object.assign({}, draftLevels), customPool: customLevelsPool.slice() }); if (levelsUndoStack.length > 40) levelsUndoStack.shift(); levelsRedoStack = []; }
    function commitRegsDraft() { if (!regsDirty) return; state.registrations = cloneRegsMap(draftRegs); var cleanNames = {}, cleanLevels = {}; Object.keys(state.registrations).forEach(function (sid) { if (draftNames[sid] && String(draftNames[sid]).trim()) cleanNames[sid] = String(draftNames[sid]).trim(); if (draftLevels[sid] && String(draftLevels[sid]).trim()) cleanLevels[sid] = String(draftLevels[sid]).trim(); }); state.studentNames = cleanNames; state.studentLevels = cleanLevels; draftRegs = cloneRegsMap(state.registrations); draftNames = Object.assign({}, state.studentNames); draftLevels = Object.assign({}, state.studentLevels); regsUndoStack = []; regsRedoStack = []; regsDirty = false; if (selectedSid && !draftRegs[selectedSid]) selectedSid = ''; syncAfterRegistrationMutation($('smAlertArea')); if ($('smAlertArea')) lastAlertHtml = $('smAlertArea').innerHTML; }
    function commitLevelsDraft() { if (!levelsDirty) return; var clean = {}; Object.keys(draftLevels || {}).forEach(function (sid) { if (state.registrations[sid]) { var v = String(draftLevels[sid] || '').trim(); if (v) clean[sid] = v; } }); state.studentLevels = clean; draftLevels = Object.assign({}, clean); levelsUndoStack = []; levelsRedoStack = []; levelsDirty = false; populateSeniorLevelDropdown(); if (typeof persistActiveSession === 'function') persistActiveSession(); lastAlertHtml = '<div class="success" style="margin:8px 0;">✓ ' + escapeHtml(tr('تم حفظ تعديلات المستويات وتحديث قائمة أولويات المستويات بنجاح.', 'Level changes saved & priority level list updated.')) + '</div>'; }
    function discardRegsDraft() { draftRegs = cloneRegsMap(state.registrations); draftNames = Object.assign({}, state.studentNames || {}); draftLevels = Object.assign({}, state.studentLevels || {}); regsUndoStack = []; regsRedoStack = []; regsDirty = false; if (selectedSid && !draftRegs[selectedSid]) selectedSid = ''; }
    function discardLevelsDraft() { draftLevels = Object.assign({}, state.studentLevels || {}); levelsUndoStack = []; levelsRedoStack = []; levelsDirty = false; customLevelsPool = []; }
    function discardAllDirtyDrafts() { if (regsDirty) discardRegsDraft(); if (levelsDirty) discardLevelsDraft(); }
    function guardUnsavedChanges(proceedFn, contextMsg) { if (!regsDirty && !levelsDirty) { pendingGuardAction = null; proceedFn(); return; } pendingGuardAction = { fn: proceedFn, msg: contextMsg || '' }; renderGuardBanner(); }
    function renderGuardBanner() {
      var slot = $('smGuardSlot'); if (!slot) return; if (!pendingGuardAction) { slot.innerHTML = ''; return; }
      var what = (regsDirty && levelsDirty) ? tr('تعديلات غير محفوظة على تسجيلات الطلاب والمستويات', 'unsaved changes to student registrations and levels') : (regsDirty ? tr('تعديلات غير محفوظة على تسجيلات الطلاب', 'unsaved changes to student registrations') : tr('تعديلات غير محفوظة على مستويات الطلاب', 'unsaved changes to student levels'));
      slot.innerHTML = '<div class="sm-guard-banner"><div><b>⚠️ ' + escapeHtml(tr('يوجد ' + what + '!', 'You have ' + what + '!')) + '</b></div><div class="btn-row" style="gap:6px;"><button type="button" id="smGuardSaveBtn" style="background:#0f766e;color:#fff;">' + tr('💾 حفظ والمتابعة', '💾 Save & Continue') + '</button><button type="button" id="smGuardDiscardBtn" style="background:#dc2626;color:#fff;">' + tr('🗑️ تجاهل التغييرات والمتابعة', '🗑️ Discard & Continue') + '</button><button type="button" id="smGuardStayBtn" class="btn-subtle">' + tr('↩️ البقاء هنا', '↩️ Stay Here') + '</button></div></div>';
      if (slot.scrollIntoView) slot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      if ($('smGuardSaveBtn')) $('smGuardSaveBtn').onclick = function () { var fn = pendingGuardAction ? pendingGuardAction.fn : null; pendingGuardAction = null; if (regsDirty) commitRegsDraft(); if (levelsDirty) commitLevelsDraft(); if (fn) fn(); };
      if ($('smGuardDiscardBtn')) $('smGuardDiscardBtn').onclick = function () { var fn = pendingGuardAction ? pendingGuardAction.fn : null; pendingGuardAction = null; discardAllDirtyDrafts(); if (fn) fn(); };
      if ($('smGuardStayBtn')) $('smGuardStayBtn').onclick = function () { pendingGuardAction = null; renderGuardBanner(); };
    }
    activeStudentManagerCloseHandler = function () { guardUnsavedChanges(function () { activeStudentManagerCloseHandler = null; modal.classList.add('hidden'); }); };

    function renderManager() {
      var allSids = Object.keys(draftRegs || {}).sort(), allCourses = (state.courses || []).slice().sort(), dynLevels = getDynamicLevelsList(), hasOrigSnap = !!(state.originalImportSnapshot && state.originalImportSnapshot.registrations);
      var expTitle = tr('تصدير شيت التسجيلات المعدّل بصيغة Excel (.xlsx) — أو CSV تلقائيًا عند عدم توفر الإنترنت', 'Export updated registrations as Excel (.xlsx) — or CSV fallback offline');
      var topHtml = '<div class="flex-between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap;"><div class="sm-tabs" style="margin:0;border:0;padding:0;"><button type="button" id="smTabRegs" class="' + (activeTab === 'regs' ? 'active' : '') + '">' + tr('📝 تسجيلات الطلاب', '📝 Student Registrations') + ' (' + allSids.length + ')' + (regsDirty ? ' ●' : '') + '</button><button type="button" id="smTabLevels" class="' + (activeTab === 'levels' ? 'active' : '') + '">' + tr('🎓 تعيين المستويات', '🎓 Assign Levels') + (levelsDirty ? ' ●' : '') + '</button></div><div class="btn-row" style="gap:6px;">' + (hasOrigSnap ? ('<button type="button" id="smRestoreOrigBtn" class="btn-subtle" style="font-size:12.5px;padding:7px 11px;">' + tr('🔄 استعادة الملف الأصلي', '🔄 Restore Original File') + '</button>') : '') + '<button type="button" id="smExportXlsxBtn" style="background:#147c66;color:#fff;" title="' + escapeHtml(expTitle) + '">' + tr('📊 تصدير شيت التسجيلات المعدّل (.xlsx)', '📊 Export Updated Sheet (.xlsx)') + '</button></div></div><div id="smGuardSlot"></div><div id="smAlertArea">' + (lastAlertHtml || '') + '</div>';

      if (activeTab === 'regs') {
        body.innerHTML = topHtml +
          '<div class="sm-lvl-actions-bar"><div class="btn-row" style="gap:6px;align-items:center;"><button type="button" id="smRegUndoBtn" class="btn-subtle"' + (regsUndoStack.length ? '' : ' disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + regsUndoStack.length + ')</button><button type="button" id="smRegRedoBtn" class="btn-subtle"' + (regsRedoStack.length ? '' : ' disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + regsRedoStack.length + ')</button>' + (regsDirty ? (' <span class="badge badge-amber">' + tr('تعديلات غير محفوظة', 'Unsaved changes') + '</span>') : '') + '</div><div class="btn-row" style="gap:6px;"><button type="button" id="smRegSaveBtn" style="background:#0f766e;color:#fff;"' + (regsDirty ? '' : ' disabled') + '>' + tr('💾 حفظ التعديلات', '💾 Save Changes') + '</button><button type="button" id="smRegCancelBtn" class="btn-subtle"' + (regsDirty ? '' : ' disabled') + '>' + tr('↩️ إلغاء وتجاهل التغييرات', '↩️ Cancel & Discard') + '</button></div></div>' +
          '<details class="gen-acc" id="smAddStudentAcc" style="margin-bottom:12px;"><summary class="gen-acc-sum"><span>➕ ' + tr('إضافة طالب جديد (تحويل متأخر)', 'Add New Student (Late Transfer)') + '</span></summary><div class="gen-acc-body"><div class="grid" style="margin:8px 0;"><label><span>' + tr('كود الطالب *', 'Student ID *') + '</span><input type="text" id="smNewSid" placeholder="20260999"></label><label><span>' + tr('الاسم (اختياري)', 'Name (optional)') + '</span><input type="text" id="smNewName" placeholder="' + escapeHtml(tr('اسم الطالب', 'Student name')) + '"></label><label><span>' + tr('المستوى (اختياري)', 'Level (optional)') + '</span><select id="smNewLevelSelect">' + buildLevelOptionsHtml(dynLevels, '', false) + '</select></label></div><button type="button" id="smCreateStudentBtn" style="background:#0f766e;color:#fff;">' + tr('إضافة الطالب وفتح مواده', 'Add Student & Edit Courses') + '</button></div></details>' +
          '<div class="sm-filter-bar"><input type="text" id="smRegSearch" style="flex:1 1 240px;" placeholder="' + escapeHtml(tr('🔍 ابحث بكود الطالب أو اسمه لتعديل مواده أو حذفه...', '🔍 Search student by ID or name to edit courses or delete...')) + '" autocomplete="off"></div><div id="smRegResults" class="prio-search-results hidden" style="margin-bottom:10px;"></div><div id="smSelectedStudentBox"></div>';
        if ($('smNewLevelSelect')) $('smNewLevelSelect').onchange = function () { if ($('smNewLevelSelect').value === '__CUSTOM__') { var nl = promptForCustomLevel(); if (nl) { $('smNewLevelSelect').innerHTML = buildLevelOptionsHtml(getDynamicLevelsList(), nl, false); $('smNewLevelSelect').value = nl; } else { $('smNewLevelSelect').value = ''; } } };
        function renderSelectedStudent() {
          var box = $('smSelectedStudentBox'); if (!box) return;
          if (!selectedSid || !draftRegs[selectedSid]) { box.innerHTML = '<p class="muted">' + escapeHtml(tr('ابحث عن أي طالب بالأعلى واضغط عليه لتعديل مواده (حذف/إضافة) أو حذفه — كل تعديلاتك محمية بزر التراجع (Undo) والإعادة (Redo) ولا تُعتمد إلا عند الضغط على «💾 حفظ التعديلات».', 'Search for a student above to edit their courses or delete them — all edits support Undo/Redo and stay staged until you click Save Changes.')) + '</p>'; return; }
          var cs = (draftRegs[selectedSid] || []).slice().sort(), nm = (draftNames && draftNames[selectedSid]) ? draftNames[selectedSid] : '', lv = (draftLevels && draftLevels[selectedSid]) ? draftLevels[selectedSid] : '';
          var addOpts = '<option value="">' + escapeHtml(tr('— اختر مادة لإضافتها للطالب —', '— Select course to add —')) + '</option>' + allCourses.filter(function (c) { return cs.indexOf(c) < 0; }).map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>'; }).join('');
          box.innerHTML = '<div class="sm-add-box"><div class="flex-between" style="margin-bottom:8px;gap:8px;flex-wrap:wrap;"><div><b>' + escapeHtml(selectedSid) + '</b>' + (nm ? (' · ' + escapeHtml(nm)) : '') + (lv ? (' <span class="badge badge-blue">' + escapeHtml(lv) + '</span>') : '') + ' · <span class="muted">' + cs.length + ' ' + tr('مواد', 'courses') + '</span></div><div class="btn-row" style="gap:6px;"><button type="button" id="smDeleteStudentBtn" style="background:#fdecec;color:#b42318;padding:6px 10px;font-size:12.5px;">' + tr('🗑️ حذف الطالب', '🗑️ Delete Student') + '</button><button type="button" id="smCloseStudentCardBtn" class="btn-subtle" style="padding:6px 10px;font-size:12.5px;">' + tr('× إغلاق الطالب', '× Close') + '</button></div></div><div class="sm-course-chips">' + (cs.length ? cs.map(function (c) { return '<span class="sm-chip">' + escapeHtml(c) + ' <button type="button" data-sm-rm-c="' + escapeHtml(c) + '">×</button></span>'; }).join('') : '<span class="muted">' + tr('لا توجد مواد مسجلة.', 'No courses registered.') + '</span>') + '</div><div class="sm-filter-bar" style="margin-top:10px;margin-bottom:0;"><select id="smAddCourseSel" style="flex:1 1 240px;">' + addOpts + '</select><button type="button" id="smAddCourseBtn" style="background:#0284c7;color:#fff;">' + tr('+ إضافة المادة', '+ Add Course') + '</button></div></div>';
          box.querySelectorAll('[data-sm-rm-c]').forEach(function (b) { b.onclick = function () { pushRegsSnapshot(); draftRegs[selectedSid] = (draftRegs[selectedSid] || []).filter(function (x) { return x !== b.getAttribute('data-sm-rm-c'); }); recomputeRegsDirty(); lastAlertHtml = ''; renderManager(); }; });
          if ($('smAddCourseSel')) attachSelectSearch($('smAddCourseSel'), tr('🔍 ابحث عن مادة لإضافتها...', '🔍 Search course to add...'), true);
          if ($('smAddCourseBtn')) $('smAddCourseBtn').onclick = function () { var cAdd = $('smAddCourseSel') ? $('smAddCourseSel').value : ''; if (!cAdd) return; if (!draftRegs[selectedSid]) draftRegs[selectedSid] = []; if (draftRegs[selectedSid].indexOf(cAdd) >= 0) return; pushRegsSnapshot(); draftRegs[selectedSid].push(cAdd); draftRegs[selectedSid].sort(); recomputeRegsDirty(); lastAlertHtml = ''; renderManager(); };
          if ($('smCloseStudentCardBtn')) $('smCloseStudentCardBtn').onclick = function () { selectedSid = ''; renderSelectedStudent(); };
          if ($('smDeleteStudentBtn')) $('smDeleteStudentBtn').onclick = function () { if (!confirm(tr('هل تريد حذف الطالب ' + selectedSid + ' من المسودة؟', 'Delete student ' + selectedSid + ' from draft?'))) return; var delSid = selectedSid; pushRegsSnapshot(); delete draftRegs[delSid]; delete draftNames[delSid]; delete draftLevels[delSid]; selectedSid = ''; recomputeRegsDirty(); lastAlertHtml = '<div class="info-note" style="margin:8px 0;">🗑️ ' + escapeHtml(tr('تم حذف الطالب «' + delSid + '» في المسودة — يمكنك التراجع بزر Undo أو الحفظ.', 'Deleted "' + delSid + '" in draft — Undo or Save.')) + '</div>'; renderManager(); };
        }
        if ($('smRegUndoBtn')) $('smRegUndoBtn').onclick = function () { if (!regsUndoStack.length) return; regsRedoStack.push({ regs: cloneRegsMap(draftRegs), names: Object.assign({}, draftNames), levels: Object.assign({}, draftLevels), selectedSid: selectedSid }); var snap = regsUndoStack.pop(); draftRegs = snap.regs; draftNames = snap.names; draftLevels = snap.levels; selectedSid = snap.selectedSid; recomputeRegsDirty(); lastAlertHtml = ''; renderManager(); };
        if ($('smRegRedoBtn')) $('smRegRedoBtn').onclick = function () { if (!regsRedoStack.length) return; regsUndoStack.push({ regs: cloneRegsMap(draftRegs), names: Object.assign({}, draftNames), levels: Object.assign({}, draftLevels), selectedSid: selectedSid }); var snap = regsRedoStack.pop(); draftRegs = snap.regs; draftNames = snap.names; draftLevels = snap.levels; selectedSid = snap.selectedSid; recomputeRegsDirty(); lastAlertHtml = ''; renderManager(); };
        if ($('smRegSaveBtn')) $('smRegSaveBtn').onclick = function () { commitRegsDraft(); renderManager(); };
        if ($('smRegCancelBtn')) $('smRegCancelBtn').onclick = function () { discardRegsDraft(); pendingGuardAction = null; lastAlertHtml = '<div class="info-note" style="margin:8px 0;">↩️ ' + escapeHtml(tr('تم إلغاء وتجاهل جميع التعديلات غير المحفوظة على تسجيلات الطلاب.', 'Discarded all unsaved registration changes.')) + '</div>'; renderManager(); };
        if ($('smCreateStudentBtn')) $('smCreateStudentBtn').onclick = function () {
          var sid = $('smNewSid') ? $('smNewSid').value.trim() : ''; if (!sid) { alert(tr('اكتب كود الطالب أولًا.', 'Enter Student ID first.')); return; }
          var existingKey = null; if (draftRegs[sid] !== undefined) existingKey = sid; else { var lowSid = sid.toLowerCase(), ks = Object.keys(draftRegs); for (var ki = 0; ki < ks.length; ki++) if (ks[ki].toLowerCase() === lowSid) { existingKey = ks[ki]; break; } }
          if (existingKey !== null) {
            lastAlertHtml = '<div class="notice" style="margin:8px 0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><span>⚠️ ' + escapeHtml(tr('الطالب بالكود «' + existingKey + '» مسجّل بالفعل — لم يتم تعديل بياناته. استخدم البحث لتعديل مواده.', 'Student ID "' + existingKey + '" is already registered.')) + '</span><button type="button" id="smOpenDupStudentBtn" class="btn-subtle" style="padding:5px 10px;font-size:12.5px;">' + tr('🔍 فتح الطالب للتعديل', '🔍 Open Student') + '</button></div>';
            if ($('smAlertArea')) { $('smAlertArea').innerHTML = lastAlertHtml; if ($('smOpenDupStudentBtn')) $('smOpenDupStudentBtn').onclick = function () { selectedSid = existingKey; lastAlertHtml = ''; renderManager(); }; }
            return;
          }
          var nmVal = $('smNewName') ? $('smNewName').value.trim() : '', lvRaw = $('smNewLevelSelect') ? $('smNewLevelSelect').value : '', lvVal = (lvRaw && lvRaw !== '__CUSTOM__') ? lvRaw.trim() : '';
          pushRegsSnapshot(); draftRegs[sid] = []; if (nmVal) draftNames[sid] = nmVal; if (lvVal) draftLevels[sid] = lvVal; selectedSid = sid; recomputeRegsDirty();
          lastAlertHtml = '<div class="info-note" style="margin:8px 0;">✓ ' + escapeHtml(tr('تمت إضافة الطالب «' + sid + '» في المسودة — أضف مواده أدناه ثم اضغط «💾 حفظ التعديلات».', 'Added student "' + sid + '" in draft — add courses below then click Save.')) + '</div>';
          renderManager();
        };
        if ($('smRegSearch')) $('smRegSearch').oninput = function () {
          var q = String($('smRegSearch').value || '').trim().toLowerCase(), resEl = $('smRegResults');
          if (!q) { resEl.classList.add('hidden'); resEl.innerHTML = ''; return; }
          var matched = allSids.filter(function (sid) { var nm = (draftNames && draftNames[sid]) ? String(draftNames[sid]).toLowerCase() : ''; return sid.toLowerCase().indexOf(q) >= 0 || (nm && nm.indexOf(q) >= 0); }).slice(0, 15);
          resEl.innerHTML = matched.length ? matched.map(function (sid) { var nm = (draftNames && draftNames[sid]) ? (' · ' + draftNames[sid]) : ''; return '<div class="prio-res-item"><span><b>' + escapeHtml(sid) + '</b>' + escapeHtml(nm) + ' <span class="muted">(' + (draftRegs[sid] || []).length + ')</span></span><button type="button" class="prio-add-btn" data-sm-pick="' + escapeHtml(sid) + '">' + tr('تعديل', 'Edit') + '</button></div>'; }).join('') : ('<div class="prio-res-item muted">' + escapeHtml(tr('لا يوجد طالب مطابق.', 'No matching student.')) + '</div>');
          resEl.querySelectorAll('[data-sm-pick]').forEach(function (b) { b.onclick = function () { selectedSid = b.getAttribute('data-sm-pick'); resEl.classList.add('hidden'); if ($('smRegSearch')) $('smRegSearch').value = ''; renderSelectedStudent(); }; });
          resEl.classList.remove('hidden');
        };
        renderSelectedStudent();
      } else {
        var lvlCounts = getAssignedLevelCounts(), activeLevelsKeys = Object.keys(lvlCounts).sort(function (a, b) { var ra = levelSortRank(a), rb = levelSortRank(b); return ra !== rb ? (ra - rb) : a.localeCompare(b, 'ar', { numeric: true }); });
        var delLvlBarHtml = activeLevelsKeys.length ? ('<div class="sm-del-lvl-bar"><span>🗑️ <b>' + tr('حذف مستوى بالكامل:', 'Delete entire level:') + '</b></span><select id="smDelLevelSelect" class="sm-lvl-select"><option value="">' + escapeHtml(tr('— اختر مستوى لحذفه —', '— Select level to delete —')) + '</option>' + activeLevelsKeys.map(function (lv) { return '<option value="' + escapeHtml(lv) + '">' + escapeHtml(lv + ' (' + lvlCounts[lv] + ' ' + tr('طالب', 'students') + ')') + '</option>'; }).join('') + '</select><button type="button" id="smDelLevelBtn" style="background:#fdecec;color:#b42318;padding:6px 11px;min-height:34px;font-size:12.5px;">' + tr('حذف المستوى وإرجاع طلابه بدون مستوى', 'Delete Level & Unassign Students') + '</button></div>') : '';
        var cOpts = '<option value="">' + escapeHtml(tr('كل المواد', 'All Courses')) + '</option>' + allCourses.map(function (c) { return '<option value="' + escapeHtml(c) + '"' + (lvlFilterCourse === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'; }).join('');
        body.innerHTML = topHtml +
          '<div class="sm-lvl-actions-bar"><div class="btn-row" style="gap:6px;align-items:center;"><button type="button" id="smLvlUndoBtn" class="btn-subtle"' + (levelsUndoStack.length ? '' : ' disabled') + '>' + tr('↩️ تراجع', '↩️ Undo') + ' (' + levelsUndoStack.length + ')</button><button type="button" id="smLvlRedoBtn" class="btn-subtle"' + (levelsRedoStack.length ? '' : ' disabled') + '>' + tr('↪️ إعادة', '↪️ Redo') + ' (' + levelsRedoStack.length + ')</button>' + (levelsDirty ? (' <span class="badge badge-amber">' + tr('تعديلات غير محفوظة', 'Unsaved changes') + '</span>') : '') + '</div><div class="btn-row" style="gap:6px;"><button type="button" id="smLvlSaveBtn" style="background:#0f766e;color:#fff;"' + (levelsDirty ? '' : ' disabled') + '>' + tr('💾 حفظ تعديلات المستويات', '💾 Save Level Changes') + '</button><button type="button" id="smLvlCancelBtn" class="btn-subtle"' + (levelsDirty ? '' : ' disabled') + '>' + tr('↩️ إلغاء وتجاهل التغييرات', '↩️ Cancel & Discard') + '</button></div></div>' +
          delLvlBarHtml +
          '<details class="gen-acc" style="margin-bottom:10px;"><summary class="gen-acc-sum"><span>📂 ' + tr('استيراد شيت مستويات منفصل أو لصق أكواد سريع', 'Import Separate Levels File or Quick Paste IDs') + '</span></summary><div class="gen-acc-body"><div class="grid" style="margin:6px 0;"><div><label style="font-weight:700;font-size:13px;display:block;margin-bottom:4px;">' + tr('رفع ملف مستويات (Excel / CSV)', 'Upload Levels File (Excel / CSV)') + '</label><input type="file" id="smLevelsFileInp" accept=".xls,.xlsx,.xlsm,.csv" style="width:100%;margin-bottom:6px;"><div style="display:flex;gap:6px;flex-wrap:wrap;"><select id="smFileFallbackLvl" class="sm-lvl-select" style="flex:1 1 170px;">' + buildLevelOptionsHtml(dynLevels, '__NONE__', true) + '</select><button type="button" id="smImportLevelsBtn" style="background:#0369a1;color:#fff;">' + tr('استيراد للمسودة', 'Import to Draft') + '</button></div></div><div><label style="font-weight:700;font-size:13px;display:block;margin-bottom:4px;">' + tr('أو لصق أكواد طلاب دفعة واحدة', 'Or paste student IDs in bulk') + '</label><textarea id="smPasteIds" rows="2" placeholder="2023001, 2023002" style="width:100%;margin-bottom:6px;"></textarea><div style="display:flex;gap:6px;flex-wrap:wrap;"><select id="smPasteLvl" class="sm-lvl-select" style="flex:1 1 150px;">' + buildLevelOptionsHtml(dynLevels, '__NONE__', true) + '</select><button type="button" id="smApplyPasteLvlBtn" style="background:#0f766e;color:#fff;">' + tr('تطبيق على الأكواد', 'Apply to IDs') + '</button></div></div></div></div></details>' +
          '<div class="sm-filter-bar"><input type="text" id="smLvlPrefix" value="' + escapeHtml(lvlFilterText) + '" placeholder="' + escapeHtml(tr('🔍 البحث بالكود...', '🔍 Search by ID...')) + '" style="width:180px;" autocomplete="off"><select id="smLvlCourse" style="max-width:220px;">' + cOpts + '</select><label class="inline-check" style="margin:0;font-size:13px;"><input type="checkbox" id="smLvlEmptyOnly"' + (lvlFilterEmptyOnly ? ' checked' : '') + '> ' + tr('بدون مستوى فقط', 'Missing level only') + '</label><button type="button" id="smSelectAllVisBtn" class="btn-subtle" style="padding:6px 10px;font-size:12.5px;">' + tr('☑️ تحديد الكل الظاهر', '☑️ Select All Visible') + '</button><button type="button" id="smClearSelBtn" class="btn-subtle" style="padding:6px 10px;font-size:12.5px;">' + tr('إلغاء التحديد', 'Clear Selection') + '</button></div>' +
          '<div id="smBulkBar" class="sm-bulk-bar hidden"><span id="smBulkCount" style="font-weight:700;"></span><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><select id="smBulkLevelSelect" class="sm-lvl-select">' + buildLevelOptionsHtml(dynLevels, '__NONE__', true) + '</select><button type="button" id="smApplyBulkLvlBtn" style="background:#0f766e;color:#fff;padding:6px 12px;">' + tr('تعيين للمحددين', 'Assign to Selected') + '</button></div></div><div id="smLevelsTableWrap" style="max-height:310px;overflow-y:auto;"></div>';
        var lastVis = [];
        function syncBulk() { if ($('smBulkBar')) $('smBulkBar').classList.toggle('hidden', checkedLevelSids.size === 0); if ($('smBulkCount')) $('smBulkCount').textContent = tr('المحددون: ' + checkedLevelSids.size + ' طالبًا', 'Selected: ' + checkedLevelSids.size + ' student(s)'); }
        function handleCustomOptionOnSelect(selEl) { if (!selEl) return; selEl.onchange = function () { if (selEl.value === '__CUSTOM__') { var nl = promptForCustomLevel(); if (nl) { selEl.innerHTML = buildLevelOptionsHtml(getDynamicLevelsList(), nl, true); selEl.value = nl; } else { selEl.value = '__NONE__'; } } }; }
        handleCustomOptionOnSelect($('smBulkLevelSelect')); handleCustomOptionOnSelect($('smPasteLvl')); handleCustomOptionOnSelect($('smFileFallbackLvl'));
        if ($('smDelLevelBtn')) $('smDelLevelBtn').onclick = function () {
          var lvDel = $('smDelLevelSelect') ? $('smDelLevelSelect').value : ''; if (!lvDel) { alert(tr('اختر المستوى المطلوب حذفه أولًا.', 'Select a level to delete first.')); return; }
          var affected = Object.keys(draftLevels).filter(function (sid) { return draftRegs[sid] && String(draftLevels[sid] || '').trim() === lvDel; }), inPool = customLevelsPool.indexOf(lvDel) >= 0;
          if (!affected.length && !inPool) return;
          pushLevelsSnapshot(); affected.forEach(function (sid) { delete draftLevels[sid]; }); customLevelsPool = customLevelsPool.filter(function (x) { return x !== lvDel; }); recomputeLevelsDirty();
          lastAlertHtml = '<div class="info-note" style="margin:8px 0;">🗑️ ' + escapeHtml(tr('تم حذف المستوى «' + lvDel + '» وإرجاع ' + affected.length + ' طالبًا إلى «بدون مستوى» في المسودة — يمكنك التراجع بزر Undo أو الحفظ.', 'Deleted level "' + lvDel + '" and unassigned ' + affected.length + ' student(s) in draft.')) + '</div>'; renderManager();
        };
        function renderLvlTbl() {
          var dynL = getDynamicLevelsList(), qId = String($('smLvlPrefix') ? $('smLvlPrefix').value : '').trim().toLowerCase(), cf = $('smLvlCourse') ? $('smLvlCourse').value : '', eo = !!($('smLvlEmptyOnly') && $('smLvlEmptyOnly').checked);
          lvlFilterText = $('smLvlPrefix') ? $('smLvlPrefix').value : ''; lvlFilterCourse = cf; lvlFilterEmptyOnly = eo;
          lastVis = allSids.filter(function (sid) { if (qId && sid.toLowerCase().indexOf(qId) < 0) return false; if (cf && (draftRegs[sid] || []).indexOf(cf) < 0) return false; if (eo && String((draftLevels && draftLevels[sid]) || '').trim()) return false; return true; });
          var hasNames = hasImportedStudentNames(), shown = lastVis.slice(0, 120);
          var rowsH = shown.map(function (sid) { var curL = (draftLevels && draftLevels[sid]) ? draftLevels[sid] : ''; return '<tr><td style="width:36px;text-align:center;"><input type="checkbox" class="sm-lvl-chk" data-sm-lsid="' + escapeHtml(sid) + '"' + (checkedLevelSids.has(sid) ? ' checked' : '') + '></td><td><b>' + escapeHtml(sid) + '</b></td>' + (hasNames ? ('<td>' + escapeHtml((draftNames && draftNames[sid]) || '—') + '</td>') : '') + '<td><select class="sm-lvl-select sm-inline-lvl" data-sm-ilvl="' + escapeHtml(sid) + '">' + buildLevelOptionsHtml(dynL, curL, false) + '</select></td></tr>'; }).join('');
          var wrap = $('smLevelsTableWrap'); if (!wrap) return;
          wrap.innerHTML = '<table><thead><tr><th style="width:36px;">✓</th><th>' + tr('كود الطالب', 'Student ID') + '</th>' + (hasNames ? ('<th>' + tr('الاسم', 'Name') + '</th>') : '') + '<th>' + tr('المستوى', 'Level') + '</th></tr></thead><tbody>' + (rowsH || ('<tr><td colspan="' + (hasNames ? 4 : 3) + '" class="muted" style="text-align:center;">' + tr('لا يوجد طلاب مطابقون.', 'No matching students.') + '</td></tr>')) + '</tbody></table>' + (lastVis.length > 120 ? ('<p class="muted" style="text-align:center;">' + tr('يُعرض أول 120 من ' + lastVis.length + ' طالبًا.', 'Showing first 120 of ' + lastVis.length + '.') + '</p>') : '');
          wrap.querySelectorAll('.sm-lvl-chk').forEach(function (chk) { chk.onchange = function () { var sid = chk.getAttribute('data-sm-lsid'); if (chk.checked) checkedLevelSids.add(sid); else checkedLevelSids.delete(sid); syncBulk(); }; });
          wrap.querySelectorAll('.sm-inline-lvl').forEach(function (sel) { sel.onchange = function () { var sid = sel.getAttribute('data-sm-ilvl'), prevV = (draftLevels && draftLevels[sid]) ? draftLevels[sid] : '', v = sel.value; if (v === '__CUSTOM__') { var nl = promptForCustomLevel(); if (!nl) { sel.value = prevV; return; } v = nl; } if (v === prevV) return; pushLevelsSnapshot(); if (v) draftLevels[sid] = v; else delete draftLevels[sid]; recomputeLevelsDirty(); lastAlertHtml = ''; renderManager(); }; });
          syncBulk();
        }
        if ($('smLvlUndoBtn')) $('smLvlUndoBtn').onclick = function () { if (!levelsUndoStack.length) return; levelsRedoStack.push({ levels: Object.assign({}, draftLevels), customPool: customLevelsPool.slice() }); var snap = levelsUndoStack.pop(); draftLevels = snap.levels; customLevelsPool = snap.customPool; recomputeLevelsDirty(); lastAlertHtml = ''; renderManager(); };
        if ($('smLvlRedoBtn')) $('smLvlRedoBtn').onclick = function () { if (!levelsRedoStack.length) return; levelsUndoStack.push({ levels: Object.assign({}, draftLevels), customPool: customLevelsPool.slice() }); var snap = levelsRedoStack.pop(); draftLevels = snap.levels; customLevelsPool = snap.customPool; recomputeLevelsDirty(); lastAlertHtml = ''; renderManager(); };
        if ($('smLvlSaveBtn')) $('smLvlSaveBtn').onclick = function () { commitLevelsDraft(); renderManager(); };
        if ($('smLvlCancelBtn')) $('smLvlCancelBtn').onclick = function () { discardLevelsDraft(); pendingGuardAction = null; lastAlertHtml = '<div class="info-note" style="margin:8px 0;">↩️ ' + escapeHtml(tr('تم إلغاء وتجاهل جميع التعديلات غير المحفوظة على المستويات.', 'Discarded all unsaved level changes.')) + '</div>'; renderManager(); };
        if ($('smLvlPrefix')) $('smLvlPrefix').oninput = renderLvlTbl;
        if ($('smLvlCourse')) $('smLvlCourse').onchange = renderLvlTbl;
        if ($('smLvlEmptyOnly')) $('smLvlEmptyOnly').onchange = renderLvlTbl;
        if ($('smSelectAllVisBtn')) $('smSelectAllVisBtn').onclick = function () { lastVis.forEach(function (sid) { checkedLevelSids.add(sid); }); renderLvlTbl(); };
        if ($('smClearSelBtn')) $('smClearSelBtn').onclick = function () { checkedLevelSids.clear(); renderLvlTbl(); };
        if ($('smApplyBulkLvlBtn')) $('smApplyBulkLvlBtn').onclick = function () {
          var selEl = $('smBulkLevelSelect'), lv = selEl ? selEl.value : '__NONE__'; if (lv === '__NONE__' || lv === '__CUSTOM__') { alert(tr('اختر المستوى أولًا من القائمة.', 'Choose a level first.')); return; }
          var toChange = []; checkedLevelSids.forEach(function (sid) { if (draftRegs[sid] && String((draftLevels && draftLevels[sid]) || '').trim() !== lv) toChange.push(sid); }); checkedLevelSids.clear();
          if (!toChange.length) { lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('جميع الطلاب المحددين لديهم نفس هذا المستوى بالفعل.', 'No changes made.')) + '</div>'; renderManager(); return; }
          pushLevelsSnapshot(); toChange.forEach(function (sid) { if (lv) draftLevels[sid] = lv; else delete draftLevels[sid]; }); recomputeLevelsDirty();
          lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('تم تطبيق التغيير على ' + toChange.length + ' طالبًا في المسودة — اضغط حفظ للاعتماد.', 'Staged changes for ' + toChange.length + ' student(s) — click Save.')) + '</div>'; renderManager();
        };
        if ($('smImportLevelsBtn')) $('smImportLevelsBtn').onclick = async function () {
          try {
            var f = $('smLevelsFileInp') && $('smLevelsFileInp').files[0]; if (!f) throw new Error(tr('اختر ملف المستويات أولًا.', 'Select a levels file first.'));
            var fbRaw = $('smFileFallbackLvl') ? $('smFileFallbackLvl').value : '', fb = (fbRaw && fbRaw !== '__NONE__' && fbRaw !== '__CUSTOM__') ? fbRaw : '';
            var res = await window.Importers.parseLevelsFile(f, fb), changed = [];
            Object.keys(res.levels).forEach(function (sid) { if (draftRegs[sid]) { var nv = String(res.levels[sid] || '').trim(); if (nv && String(draftLevels[sid] || '').trim() !== nv) changed.push([sid, nv]); } });
            if (!changed.length) { lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('لم يتغير أي مستوى.', 'No levels changed.')) + '</div>'; renderManager(); return; }
            pushLevelsSnapshot(); changed.forEach(function (pair) { draftLevels[pair[0]] = pair[1]; }); recomputeLevelsDirty();
            lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('تم تحديث مستويات ' + changed.length + ' طالبًا في المسودة.', 'Updated levels for ' + changed.length + ' student(s) in draft.')) + '</div>'; renderManager();
          } catch (e) { if ($('smAlertArea')) $('smAlertArea').innerHTML = '<div class="conflict-alert" style="margin:8px 0;">⚠️ ' + escapeHtml(e.message || String(e)) + '</div>'; }
        };
        if ($('smApplyPasteLvlBtn')) $('smApplyPasteLvlBtn').onclick = function () {
          var ids = parseStudentIdTokens($('smPasteIds') ? $('smPasteIds').value : ''), lv = $('smPasteLvl') ? $('smPasteLvl').value : '__NONE__';
          if (!ids.length || lv === '__NONE__' || lv === '__CUSTOM__') { alert(tr('أدخل الأكواد واختر المستوى أولًا.', 'Enter IDs and choose a level first.')); return; }
          var changed = []; ids.forEach(function (sid) { if (draftRegs[sid] && String(draftLevels[sid] || '').trim() !== lv) changed.push(sid); });
          if (!changed.length) { lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('لم يحدث تغيير.', 'No changes made.')) + '</div>'; renderManager(); return; }
          pushLevelsSnapshot(); changed.forEach(function (sid) { if (lv) draftLevels[sid] = lv; else delete draftLevels[sid]; }); recomputeLevelsDirty();
          lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('تم تطبيق المستوى على ' + changed.length + ' طالبًا في المسودة.', 'Applied level to ' + changed.length + ' student(s) in draft.')) + '</div>'; renderManager();
        };
        renderLvlTbl();
      }
      if ($('smTabRegs')) $('smTabRegs').onclick = function () { if (activeTab === 'regs') return; guardUnsavedChanges(function () { activeTab = 'regs'; lastAlertHtml = ''; renderManager(); }); };
      if ($('smTabLevels')) $('smTabLevels').onclick = function () { if (activeTab === 'levels') return; guardUnsavedChanges(function () { activeTab = 'levels'; lastAlertHtml = ''; renderManager(); }); };
      if ($('smRestoreOrigBtn')) $('smRestoreOrigBtn').onclick = function () {
        if (!state.originalImportSnapshot) return;
        if (!confirm(tr('هل تريد استعادة جميع تسجيلات وأسماء ومستويات الطلاب كما كانت في الملف الأصلي تمامًا؟', 'Restore all student registrations, names, and levels to the original uploaded file?'))) return;
        state.registrations = cloneRegsMap(state.originalImportSnapshot.registrations); state.studentNames = Object.assign({}, state.originalImportSnapshot.studentNames || {}); state.studentLevels = Object.assign({}, state.originalImportSnapshot.studentLevels || {});
        if (Array.isArray(state.originalImportSnapshot.courses)) state.courses = state.originalImportSnapshot.courses.slice();
        draftRegs = cloneRegsMap(state.registrations); draftNames = Object.assign({}, state.studentNames); draftLevels = Object.assign({}, state.studentLevels);
        regsUndoStack = []; regsRedoStack = []; regsDirty = false; levelsUndoStack = []; levelsRedoStack = []; levelsDirty = false; customLevelsPool = []; selectedSid = ''; pendingGuardAction = null;
        syncAfterRegistrationMutation($('smAlertArea'));
        lastAlertHtml = '<div class="success" style="margin:8px 0;">🔄 ' + escapeHtml(tr('تمت استعادة بيانات الملف الأصلي بالكامل.', 'Restored original file data completely.')) + '</div>'; renderManager();
      };
      if ($('smExportXlsxBtn')) $('smExportXlsxBtn').onclick = function () {
        guardUnsavedChanges(function () {
          var fmt = window.Importers.exportRegistrationsXlsx(state.registrations, state.studentNames, state.studentLevels, state.courseCodes, isEn());
          if (fmt === 'csv') lastAlertHtml = '<div class="info-note" style="margin:8px 0;">ℹ️ ' + escapeHtml(tr('تم التصدير بصيغة CSV (بديل Excel بدون إنترنت).', 'Exported as CSV (offline Excel fallback).')) + '</div>';
          renderManager();
        });
      };
      renderGuardBanner();
    }
    renderManager();
    modal.classList.remove('hidden');
  }
  if ($('openStudentManagerBtn')) $('openStudentManagerBtn').onclick = openStudentManagerModal;
  if ($('closeStudentManagerModal') && $('studentManagerModal')) {
    $('closeStudentManagerModal').onclick = function () { if (typeof activeStudentManagerCloseHandler === 'function') activeStudentManagerCloseHandler(); else $('studentManagerModal').classList.add('hidden'); };
    $('studentManagerModal').onclick = function (e) { if (e.target === $('studentManagerModal')) { if (typeof activeStudentManagerCloseHandler === 'function') activeStudentManagerCloseHandler(); else $('studentManagerModal').classList.add('hidden'); } };
  }

  function renderMetricsGuideHtml() {
    var items = isEn() ? [
      ['Penalty Score & Penalty/Student', 'Total unweighted discomfort across all students on a fair 1× scale (0-day consecutive exams carry 15 + 10×target; study-day shortfalls carry (target − gap)²; repeated consecutive pairs add fairness penalty). Lower is better. Internal student priorities guide the solver without distorting this comparison score.'],
      ['Relative Quality (GQI %)', 'Normalized 0%–100% score comparing this schedule against a schedule-independent worst-case baseline W_max (valid schedules only). 95%+ is excellent, 90%–95% is very good.'],
      ['Exam Days & Date Range', 'Number of distinct days with scheduled exams, with the first and last exam dates shown right underneath.'],
      ['Prep Time Met (%) · Shortfalls · Avg Gap', 'Percentage of non-first exams meeting their target study days, paired with total shortfall count and average full study days between consecutive exams (excluding non-study holidays).'],
      ['Consecutive Exams (Clickable Pills)', 'Shows counts for 3+ consecutive exam days, multiple consecutive pairs (2+2), and 2-day consecutive students. Click any pill to open the affected students sorted by pressure (with name toggle & visual timetable view).'],
      ['Conflict Status Badge', 'Shown right beside the schedule title (✓ 0 Conflicts in green, or ⚠️ red alert if any physical same-period conflict or disallowed two-period difficulty pair exists).']
    ] : [
      ['نقاط الضرر ومتوسط الضرر/طالب', 'مجموع العقوبات الحقيقية لجميع الطلاب على مقياس محايد (1× للكل) لمقارنة عادلة بين أي جدولين حتى مع تفعيل أولويات داخلية في المحرك. التتالي (0 يوم راحة) يأخذ أعلى عقوبة (15 + 10×الهدف)، ونقص المذاكرة يأخذ مربع النقص (الهدف − الفجوة)²، وتكرار التتالي يضيف عقوبة عدالة. كلما قلّ الرقم كان الجدول أفضل.'],
      ['مؤشر الجودة النسبي (GQI %)', 'مقياس معياري من 0% إلى 100% ينسب ضرر الجدول إلى أسوأ ضرر نظري ممكن W_max (يُعرض للجداول الصالحة فقط)؛ 95% فأعلى ممتاز، و90%–95% جيد جدًا.'],
      ['أيام الامتحانات ونطاق التواريخ', 'عدد الأيام الفعلية التي يُعقد فيها امتحان واحد على الأقل، وأسفلها تاريخ أول وآخر امتحان في الجدول.'],
      ['استيفاء وقت المذاكرة (%) · النقص · المتوسط', 'نسبة الامتحانات المستوفية لأيام المذاكرة المستهدفة، وأسفلها عدد حالات نقص الاستعداد ومتوسط أيام المذاكرة الفعلية بين كل امتحانين (بعد استبعاد الإجازات غير المحتسبة للمذاكرة).'],
      ['التتاليات (شارات تفاعلية قابلة للضغط)', 'تجمع طلاب 3+ أيام متتالية، وطلاب التتاليات المتعددة (2+2)، وطلاب اليومين المتتاليين في بطاقة واحدة. اضغط على أي شارة لعرض قائمة الطلاب المتأثرين مرتبين حسب الضغط مع خيار إظهار/إخفاء الأسماء.'],
      ['شارة التعارضات', 'تظهر بجانب عنوان الجدول مباشرة (✓ بلا تعارضات بالأخضر، أو تنبيه أحمر ⚠️ للتعارض في نفس الفترة، وبرتقالي ⚡ لمخالفة صعوبة الفترتين).']
    ];
    return '<div class="metric-guide-row"><details class="metric-guide"><summary>ℹ️ ' + tr('شرح معاني مؤشرات تقييم الجدول (اضغط للعرض)', 'What do these metrics mean? (click to expand)') + '</summary><ul>' +
      items.map(function (it) { return '<li><b>' + escapeHtml(it[0]) + ':</b> ' + escapeHtml(it[1]) + '</li>'; }).join('') +
      '</ul></details><button type="button" class="btn-subtle dmg-manual-trigger" data-open-damage-manual="1">📐 ' + tr('دليل حساب نقاط الضرر', 'Damage Manual') + '</button></div>';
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

    var tpCapActive = getTwoPeriodCap();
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

    function applyHoverMulti(selectedList) {
      clearHover();
      if (!selectedList.length) return;
      var selSet = new Set(selectedList);
      var srcRows = new Set();
      var isTwoPeriodGrid = rows.some(function (r) { return (r.getAttribute(rowAttr) || '').indexOf('|') >= 0; });
      var conflictRows = new Set();
      var forbiddenDays = new Set();
      var warnDays = new Set();

      for (var i = 0; i < pills.length; i++) {
        var p = pills[i];
        var cn = p.getAttribute(pillAttr);
        if (!cn) continue;
        if (selSet.has(cn)) {
          p.classList.add('hover-source');
          var sr = p.closest('[' + rowAttr + ']');
          if (sr) srcRows.add(sr);
          continue;
        }
        var conflictsAny = false;
        var r = p.closest('[' + rowAttr + ']');
        for (var s = 0; s < selectedList.length; s++) {
          var selC = selectedList[s];
          var confs = adj[selC] || {};
          if (confs[cn]) {
            conflictsAny = true;
            if (r) {
              conflictRows.add(r);
              if (isTwoPeriodGrid) {
                var rVal = r.getAttribute(rowAttr) || '';
                var rDay = stripSlotDate(rVal);
                var pol = window.Core.sameDayPairPolicy(state.difficulties[selC], state.difficulties[cn], tpCapActive);
                if (!pol.allowed) forbiddenDays.add(rDay);
                else warnDays.add(rDay);
              }
            }
          }
        }
        if (conflictsAny) p.classList.add('hover-conflict');
      }
      for (var j = 0; j < rows.length; j++) {
        var row = rows[j];
        if (selectedList.length === 1 && srcRows.has(row)) continue;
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

    var selectedCourses = [];
    var pairBanner = containerEl.querySelector('.pair-intersect-banner');
    function hidePairBanner() {
      if (pairBanner) pairBanner.classList.add('hidden');
    }
    function clearAllSelection() {
      selectedCourses = [];
      clearHover();
      hidePairBanner();
    }
    function showPairBanner(list) {
      if (!pairBanner || !list || list.length < 2) {
        hidePairBanner();
        return;
      }
      var shared = getSharedStudentsAcross(list);
      var joined = list.map(function (c) { return escapeHtml(c); }).join(' ∩ ');
      pairBanner.innerHTML =
        '<div>🔗 <b>' + tr('المشتركون بين (' + list.length + ' مواد):', 'Shared across (' + list.length + ' courses):') + '</b> ' + joined +
        ' — <span class="badge ' + (shared.length ? 'badge-blue' : 'badge-green') + '">' + shared.length + ' ' + tr('طالبًا', 'student(s)') + '</span></div>' +
        '<div style="display:flex;gap:6px;align-items:center;">' +
          (shared.length ? ('<button type="button" class="link-count-btn" data-pair-open="1">' + tr('عرض الطلاب', 'View Students') + '</button>') : '') +
          '<button type="button" class="prio-chip-rm" data-pair-close="1" title="' + escapeHtml(tr('إلغاء التحديد', 'Clear Selection')) + '">×</button>' +
        '</div>';
      pairBanner.classList.remove('hidden');
      var openBtn = pairBanner.querySelector('[data-pair-open]');
      if (openBtn) openBtn.onclick = function (ev) { ev.stopPropagation(); showSharedStudentsModal(list.slice()); };
      var closeBtn = pairBanner.querySelector('[data-pair-close]');
      if (closeBtn) closeBtn.onclick = function (ev) { ev.stopPropagation(); clearAllSelection(); };
    }
    pills.forEach(function (pill) {
      var cn = pill.getAttribute(pillAttr);
      pill.addEventListener('click', function (e) {
        e.stopPropagation();
        var idx = selectedCourses.indexOf(cn);
        if (idx >= 0) {
          selectedCourses.splice(idx, 1);
        } else {
          selectedCourses.push(cn);
        }
        if (!selectedCourses.length) {
          clearAllSelection();
        } else {
          applyHoverMulti(selectedCourses);
          if (selectedCourses.length >= 2) showPairBanner(selectedCourses);
          else hidePairBanner();
        }
      });
    });
    if (containerEl._docClearClick) {
      document.removeEventListener('click', containerEl._docClearClick);
    }
    if (containerEl._docClearKey) {
      document.removeEventListener('keydown', containerEl._docClearKey);
    }
    containerEl._docClearClick = function (e) {
      if (!selectedCourses.length) return;
      if (e.target && e.target.closest && (
        e.target.closest('[' + pillAttr + ']') ||
        e.target.closest('.pair-intersect-banner') ||
        e.target.closest('#infoListModal')
      )) return;
      clearAllSelection();
    };
    containerEl._docClearKey = function (e) {
      if (e.key === 'Escape' && selectedCourses.length) clearAllSelection();
    };
    document.addEventListener('click', containerEl._docClearClick);
    document.addEventListener('keydown', containerEl._docClearKey);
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

    var metrics = buildScheduleSummaryMetrics(data);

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
    var cmpHardConfMap = {};
    var cmpWarnConfMap = {};
    (data.conflicts || []).forEach(function (cf) {
      var targetMap = cf.same_day_forbidden ? cmpWarnConfMap : cmpHardConfMap;
      if (!targetMap[cf.course_a]) targetMap[cf.course_a] = [];
      if (!targetMap[cf.course_b]) targetMap[cf.course_b] = [];
      targetMap[cf.course_a].push(cf.course_b + ' (' + cf.affected_students + ')');
      targetMap[cf.course_b].push(cf.course_a + ' (' + cf.affected_students + ')');
    });
    var renderCmpPill = function (c) {
      var isHard = !!(cmpHardConfMap[c] && cmpHardConfMap[c].length);
      var isWarn = !isHard && !!(cmpWarnConfMap[c] && cmpWarnConfMap[c].length);
      var cls = 'course-pill' + (isHard ? ' conflict-pill' : (isWarn ? ' conflict-pill-warn' : ''));
      var tip = isHard
        ? tr('⚠️ تعارض في نفس الفترة مع: ' + cmpHardConfMap[c].join('، ') + ' · اسحب المادة لنقلها وحل التعارض', '⚠️ Same-period conflict with: ' + cmpHardConfMap[c].join(', ') + ' · Drag to resolve')
        : (isWarn
          ? tr('⚡ مخالفة صعوبة فترتين مع: ' + cmpWarnConfMap[c].join('، ') + ' (لا يُسمح بمادة صعبة أو متوسط+متوسط في نفس اليوم حتى لو بفترتين)', '⚡ Two-period difficulty policy violation with: ' + cmpWarnConfMap[c].join(', ') + ' (hard+any or medium+medium not allowed same day)')
          : tr('اسحب المادة لنقلها ليوم/فترة أخرى أو للأسفل لإزالتها · اضغط لتمييز المواد المتعارضة', 'Drag to move or drop in Unscheduled tray · Click to highlight conflicts'));
      var icon = isHard ? '⚠️ ' : (isWarn ? '⚡ ' : '');
      return '<span class="' + cls + '" draggable="true" data-cmp-drag="' + escapeHtml(c) + '" title="' + escapeHtml(tip) + '">' +
        icon + escapeHtml(c) + ' <span class="course-cnt-subtle">(' + (cCounts[c] || 0) + ')</span>' +
        '<button type="button" class="pill-unsched-btn" data-cmp-unsched="' + escapeHtml(c) + '" title="' + tr('إزالة المادة من الجدول (تركها بدون تاريخ)', 'Remove from schedule (move to Unscheduled)') + '">×</button></span>';
    };
    var schedRowsHtml = sortedDates.map(function (d) {
      var dayCs = byD[d] || [];
      var dayHasHard = dayCs.some(function (c) { return !!(cmpHardConfMap[c] && cmpHardConfMap[c].length); });
      var dayHasWarn = !dayHasHard && dayCs.some(function (c) { return !!(cmpWarnConfMap[c] && cmpWarnConfMap[c].length); });
      var dayRowConfCls = dayHasHard ? ' has-conflict-day' : (dayHasWarn ? ' has-warn-day' : '');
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
        return '<tr class="drop-row' + dayRowConfCls + '" data-cmp-day-row="' + escapeHtml(d) + '">' + dayTd +
          '<td class="period-cell" data-cmp-drop="' + escapeHtml(d + '|1') + '">' + p1Html + '</td>' +
          '<td class="swap-col">' + swapPBtn + '</td>' +
          '<td class="period-cell" data-cmp-drop="' + escapeHtml(d + '|2') + '">' + p2Html + '</td></tr>';
      }
      var pills = dayCs.length
        ? dayCs.map(renderCmpPill).join('')
        : '<span class="muted">' + tr('يوم فارغ مضاف — اسحب مادة هنا', 'Added empty day — drag a course here') + '</span>';
      return '<tr class="drop-row' + dayRowConfCls + '" data-cmp-drop="' + escapeHtml(d) + '">' + dayTd + '<td>' + pills + '</td></tr>';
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
      '<div class="flex-between"><h3>' + tr('تفاصيل التقييم: ', 'Evaluation Details: ') + escapeHtml(item.label) + '<button type="button" id="cmpDetailRenameBtn" class="rename-btn" title="' + escapeHtml(tr('تعديل اسم الجدول', 'Rename schedule')) + '">✏️</button>' + renderConflictStatusPill(data.conflict_pair_count) + '</h3>' +
      '<div class="btn-row">' +
        '<button type="button" id="cmpExportXlsx" style="background:#147c66;color:#fff;">' + tr('📊 تصدير Excel', '📊 Export Excel') + '</button>' +
        '<button type="button" id="cmpPrintPdfBtn" style="background:#475569;color:#fff;">' + tr('🖨️ طباعة / PDF', '🖨️ Print / PDF') + '</button>' +
        '<button type="button" id="cmpRefreshEvalBtn" style="background:#0369a1;color:#fff;">' + tr('🔄 تحديث التقييم', '🔄 Refresh Eval') + '</button>' +
        '<button type="button" id="cmpPortalShareBtn" style="background:#0f766e;color:#fff;">' + tr('🎓 رابط بوابة الطلاب', '🎓 Student Portal Link') + '</button>' +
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
          ((item._impactHidden && (item._lastImpact || item._totalImpact)) ? '<button type="button" id="cmpImpactShowBtn" class="btn-subtle">' + tr('📊 إظهار أثر التعديل', '📊 Show Edit Impact') + '</button>' : '') +
          renderTableSearchHtml('cmp') +
        '</div>' +
        '<div class="add-day-inline">' +
          '<input type="date" id="cmpAddDayInput" value="' + escapeHtml(nextSuggestedIsoDate(sortedDates)) + '">' +
          '<button type="button" id="cmpAddDayBtn" style="background:#0f766e;color:#fff;">' + tr('➕ إضافة يوم للجدول', '➕ Add Day') + '</button>' +
        '</div>' +
        '<span class="muted">' + tr('💡 اضغط على أي مادة (مجدولة أو غير مجدولة) لتمييز الأيام الآمنة (أخضر) والمتعارضة (أحمر) · اسحبها لأي يوم، أو اضغط × لإزالتها للأسفل.', '💡 Click any course (scheduled or unscheduled) to highlight safe (green) & conflicting (red) days · Drag to any day, or click × to unschedule.') + '</span>' +
      '</div>' +
      renderImpactBannerHtml(item, 'cmp') + '<div class="pair-intersect-banner hidden"></div>' + renderCourseBreakdownHtml(data, item._prevData || null, 'cmp') + '<table><tr><th>' + tr('اليوم والتاريخ', 'Day & Date') + '</th>' + (cmpTwoP ? ('<th>' + tr('الفترة الأولى', 'Period 1') + '</th><th class="swap-col" title="' + tr('تبديل الفترتين', 'Swap Periods') + '">⇄</th><th>' + tr('الفترة الثانية', 'Period 2') + '</th>') : ('<th>' + tr('المواد', 'Courses') + '</th>')) + '</tr>' + schedRowsHtml + '</table>' +
      '<details class="gen-manual-acc"><summary><span>' + tr('✏️ تعديل تواريخ المواد أو تبديل يومين بالقوائم (اختياري — يمكنك السحب والإفلات مباشرة أعلاه)', '✏️ Edit Course Dates / Swap Days via Dropdowns (optional — you can drag & drop directly above)') + '</span><span class="bd-sum-cta">' + tr('فتح الأدوات', 'Expand') + ' <span class="bd-chevron">▾</span></span></summary><div class="gen-manual-acc-body"><div class="manual-edit-box" style="margin:6px 0 0;">' +
      '<div class="manual-filter-row">' +
        '<label class="inline-check" style="margin:0;"><input type="checkbox" id="cmpEditUnschedOnly"' + (state.manualUnschedOnly ? ' checked' : '') + '> <span>' + tr('إظهار المواد بدون تاريخ فقط', 'Show unscheduled courses only') + ' (' + missingCoursesArr.length + ')</span></label>' +
      '</div>' +
      '<div class="grid" style="margin:8px 0;">' +
        '<label>' + tr('اختر المادة', 'Select Course') + '<select id="cmpEditCourse">' + courseOptsHtml + '</select></label>' +
        '<label>' + tr('التاريخ الجديد', 'New Date') + '<input id="cmpEditDate" type="date" value="' + escapeHtml(state.lastManualEditDate || stripSlotDate(defaultDateVal)) + '"></label>' +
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
      '<div id="cmpEditMsg" class="muted" style="margin-top:8px;"></div></div></div></details>' +
      '<h3>' + tr('تفاصيل التعارضات', 'Conflict Details') + '</h3>' + (data.conflicts.length ? '<table><tr><th>' + tr('المادة الأولى', 'Course A') + '</th><th>' + tr('المادة الثانية', 'Course B') + '</th><th>' + tr('الطلاب', 'Students') + '</th></tr>' + data.conflicts.map(function (x) { return '<tr><td>' + escapeHtml(x.course_a) + '</td><td>' + escapeHtml(x.course_b) + '</td><td><button type="button" class="link-count-btn" data-cmp-conf-a="' + escapeHtml(x.course_a) + '" data-cmp-conf-b="' + escapeHtml(x.course_b) + '">' + x.affected_students + ' ' + tr('طالب', 'students') + '</button></td></tr>'; }).join('') + '</table>' : '<p class="success">' + tr('لا توجد تعارضات.', 'No conflicts.') + '</p>') +
      '<h3>' + tr('حالات الطلاب الأكثر ضغطًا (اضغط «عرض الجدول» لأي طالب)', 'Most Pressured Students (click View for any student)') + '</h3>' + renderWorstStudentsHtml(data.all_student_cases || data.worst_student_cases, 'evalStudentSearch');

    bindStudentTableInteractions('evalStudentSearch', $('report'), data.all_student_cases || data.worst_student_cases, item.schedule);
    bindConsecDrilldowns($('report'), data, item.schedule);

    $('report').querySelectorAll('[data-switch-detail]').forEach(function (b) {
      b.onclick = function () {
        state.activeCompareIdx = Number(b.getAttribute('data-switch-detail'));
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
      };
    });

    function refreshManualCourseSelect() {
      var sel = $('cmpEditCourse');
      if (!sel) return;
      var onlyUnsched = !!($('cmpEditUnschedOnly') && $('cmpEditUnschedOnly').checked);
      state.manualUnschedOnly = onlyUnsched;
      var filtered = editableCourses.filter(function (c) {
        if (onlyUnsched && item.schedule && item.schedule[c]) return false;
        return true;
      });
      if (!filtered.length) {
        sel.innerHTML = '<option value="">' + escapeHtml(tr('— لا توجد مواد مطابقة —', '— No matching courses —')) + '</option>';
      } else {
        var curVal = sel.value;
        sel.innerHTML = filtered.map(function (c) {
          var curD = (item.schedule && item.schedule[c]) ? item.schedule[c] : tr('بدون تاريخ', 'No date');
          return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + ' (' + escapeHtml(curD) + ')</option>';
        }).join('');
        if (curVal && filtered.indexOf(curVal) >= 0) sel.value = curVal;
      }
      attachSelectSearch(sel, tr('🔍 اكتب للبحث عن مادة...', '🔍 Type to search course...'), false);
    }
    if ($('cmpEditUnschedOnly')) $('cmpEditUnschedOnly').onchange = refreshManualCourseSelect;
    refreshManualCourseSelect();

    if ($('cmpEditCourse') && $('cmpEditDate')) {
      $('cmpEditCourse').onchange = function () {
        var c = $('cmpEditCourse').value;
        if (item.schedule && item.schedule[c]) {
          $('cmpEditDate').value = stripSlotDate(item.schedule[c]);
        } else if (state.lastManualEditDate) {
          $('cmpEditDate').value = state.lastManualEditDate;
        }
      };
      $('cmpEditDate').onchange = function () {
        if ($('cmpEditDate').value) state.lastManualEditDate = $('cmpEditDate').value;
      };
    }
    if ($('cmpDetailRenameBtn')) $('cmpDetailRenameBtn').onclick = function () { var nn = prompt(tr('أدخل الاسم الجديد للجدول:', 'Enter new schedule name:'), item.label); if (nn !== null && nn.trim()) { item.label = nn.trim(); renderComparisonTable(); renderEvaluationDetail(item); } };
    bindImpactBannerControls(item, 'cmp', function () { renderEvaluationDetail(item); });
    bindTableSearch($('report'), 'cmp', item.schedule || {}, 'data-cmp-drag');
    bindCourseBreakdown($('report'), data, item.schedule || {}, 'cmp', 'data-cmp-drag');
    $('report').querySelectorAll('[data-cmp-conf-a]').forEach(function (btn) {
      btn.onclick = function () {
        showSharedStudentsModal(btn.getAttribute('data-cmp-conf-a'), btn.getAttribute('data-cmp-conf-b'));
      };
    });
    if ($('cmpRefreshEvalBtn')) { $('cmpRefreshEvalBtn').onclick = reEvaluateAllCompared; }
    if ($('cmpPortalShareBtn')) {
      $('cmpPortalShareBtn').onclick = function () {
        if (window.PortalShare) {
          window.PortalShare.open(item.schedule || {}, state.registrations, state.examRequired, getNonStudyHolidays(), item.label);
        }
      };
    }

    function commitComparedSchedule(nextSched) {
      try {
        var prevSchedSnap = Object.assign({}, item.schedule || {});
        var prevEvSnap = item.data;
        item._history.push({ schedule: prevSchedSnap, data: prevEvSnap });
        item._redo = [];
        item.schedule = nextSched;
        readTargetsFromUI();
        var cmpEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(item.schedule) || !!item._manualTwoPeriod });
        item.data = window.Core.evaluateSchedule(
          item.schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), cmpEvalOpts
        );
        item._prevData = prevEvSnap;
        item._lastImpact = computeEditImpact(prevEvSnap, item.data, prevSchedSnap, item.schedule);
        item._totalImpact = computeEditImpact(item._originalData, item.data, item._originalSchedule, item.schedule);
        item._impactHidden = false;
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
        state.lastManualEditDate = stripSlotDate(dVal);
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

    if ($('cmpUndoBtn')) $('cmpUndoBtn').onclick = function () { if (!item._history || !item._history.length) return; item._redo.push({ schedule: Object.assign({}, item.schedule || {}), data: item.data }); var prev = item._history.pop(); item.schedule = prev.schedule; item.data = prev.data; item._prevData = null; if (!item._history.length) { item._lastImpact = null; item._totalImpact = null; item._impactHidden = false; } else { item._totalImpact = computeEditImpact(item._originalData, item.data, item._originalSchedule, item.schedule); item._lastImpact = item._totalImpact; item._impactMode = 'total'; } renderComparisonTable(); renderEvaluationDetail(item); };
    if ($('cmpRedoBtn')) $('cmpRedoBtn').onclick = function () { if (!item._redo || !item._redo.length) return; var prevEv = item.data, prevSc = Object.assign({}, item.schedule || {}); item._history.push({ schedule: prevSc, data: prevEv }); var nxt = item._redo.pop(); item.schedule = nxt.schedule; item.data = nxt.data; item._prevData = prevEv; item._lastImpact = computeEditImpact(prevEv, item.data, prevSc, item.schedule); item._totalImpact = computeEditImpact(item._originalData, item.data, item._originalSchedule, item.schedule); item._impactHidden = false; renderComparisonTable(); renderEvaluationDetail(item); };
    if ($('cmpResetBtn')) $('cmpResetBtn').onclick = function () { if (!item._originalSchedule) return; item._history = []; item._redo = []; item.schedule = Object.assign({}, item._originalSchedule); item.data = item._originalData; item._prevData = null; item._lastImpact = null; item._totalImpact = null; item._impactHidden = false; renderComparisonTable(); renderEvaluationDetail(item); };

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

  if ($('refreshCompareBtn')) {
    $('refreshCompareBtn').onclick = reEvaluateAllCompared;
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
      var recHtml = '', suggestedEndDate = null, suggestedDays = null, suggestedCap = null;
      if (state.registrations && window.SolverClient && typeof window.SolverClient.prepareProblemPayload === 'function') {
        try {
          var baseP = { registrations: state.registrations, start_date: $('start') ? $('start').value : todayLocalIso(0), mode: getCalendarMode(), end_date: $('end') ? $('end').value : null, max_horizon_days: Math.max(60, Number($('maxHorizon') ? $('maxHorizon').value : 60) || 60), blocked_weekdays: getBlockedWeekdays(), holidays: getRegularHolidays(), non_study_holidays: getNonStudyHolidays(), exam_required: state.examRequired, difficulties: state.difficulties, difficulty_targets: state.difficultyTargets, course_targets: state.courseTargets, manual_overrides: state.manualOverrides, titanium_links: state.titaniumLinks, course_date_constraints: state.courseDateConstraints, max_students_per_day: getMaxStudentsPerDay(), consecutive_3_mode: $('consec3Mode') ? $('consec3Mode').value : 'hard', fairness_multi_consec: $('fairnessMulti') ? $('fairnessMulti').checked : true };
          var autoPrep = window.SolverClient.prepareProblemPayload(Object.assign({}, baseP, { mode: 'auto', extra_span_days: 2, two_period_mode: false }), window.Core);
          if (autoPrep && !autoPrep.earlyResult && autoPrep.meta && autoPrep.meta.activeDates && autoPrep.meta.activeDates.length) { suggestedEndDate = autoPrep.meta.activeDates[autoPrep.meta.activeDates.length - 1]; suggestedDays = autoPrep.meta.activeDates.length; }
          var capOrder = ['strict_ee', 'strict_em', 'flexible', 'open'], capNames = { strict_ee: tr('سهل + سهل فقط', 'Easy + Easy only'), strict_em: tr('حتى سهل + متوسط', 'up to Easy + Medium'), flexible: tr('حتى سهل+صعب ومتوسط+متوسط', 'up to Easy+Hard & Med+Med'), open: tr('مفتوح حتى صعب + صعب', 'Open up to Hard + Hard') };
          if (baseP.mode === 'fixed' && baseP.end_date) { for (var ci = 0; ci < capOrder.length; ci++) { var cTry = capOrder[ci], tpPrep = window.SolverClient.prepareProblemPayload(Object.assign({}, baseP, { two_period_mode: true, two_period_cap: cTry, allow_easy_medium_same_day: cTry !== 'strict_ee' }), window.Core); if (tpPrep && !tpPrep.earlyResult) { suggestedCap = cTry; break; } } }
          if (suggestedEndDate || suggestedCap) {
            recHtml = '<div class="smart-recovery-card"><h4>🧭 ' + tr('المستشار الذكي — حلول جاهزة بضغطة واحدة', 'Smart Guided Recovery — One-Click Solutions') + '</h4><p>' + tr('الفترة الحالية ضيقة على جدول فترة واحدة بلا تعارضات. اختر الحل الأنسب لسياسة الكلية وسيضبط النظام الإعدادات ويعيد البحث تلقائيًا:', 'The current window is too tight for a conflict-free single-period timetable. Pick an option and retry in one click:') + '</p><div class="smart-rec-btns">' +
              (suggestedCap ? ('<button type="button" id="smartRecTwoPBtn" style="background:#0f766e;color:#fff;">⚡ ' + tr('تفعيل الفترتين (' + capNames[suggestedCap] + ') وإعادة البحث', 'Enable 2-Period (' + capNames[suggestedCap] + ') & Retry') + '</button>') : '') +
              (suggestedEndDate ? ('<button type="button" id="smartRecExtendBtn" style="background:#0369a1;color:#fff;">📅 ' + tr('تمديد النهاية تلقائيًا إلى ' + suggestedEndDate + ' (' + suggestedDays + ' يومًا · فترة واحدة)', 'Auto-Extend End Date to ' + suggestedEndDate + ' (' + suggestedDays + 'd · 1 Period)') + '</button>') : '') +
            '</div></div>';
          }
        } catch (_) {}
      }
      $('generateResult').innerHTML = badge + '<p class="danger">' + escapeHtml(res.message || tr('لم يتم إيجاد حل.', 'No feasible schedule found.')) + '</p>' + recHtml;
      if ($('smartRecTwoPBtn') && suggestedCap) $('smartRecTwoPBtn').onclick = function () { if ($('twoPeriodMode')) $('twoPeriodMode').checked = true; if ($('twoPeriodCap')) $('twoPeriodCap').value = suggestedCap; syncTwoPeriodUI(); updateGenAccordionBadges(); $('runGenerate').click(); };
      if ($('smartRecExtendBtn') && suggestedEndDate) $('smartRecExtendBtn').onclick = function () { if ($('twoPeriodMode')) $('twoPeriodMode').checked = false; syncTwoPeriodUI(); updateGenAccordionBadges(); var fxRad = document.querySelector('input[name="calMode"][value="fixed"]'); if (fxRad) fxRad.checked = true; syncCalendarModeUI(); if ($('end')) $('end').value = suggestedEndDate; refreshVisualCalendarNow(); $('runGenerate').click(); };
      return;
    }
    if (state.activeSolutionIdx >= res.solutions.length) state.activeSolutionIdx = Math.max(0, res.solutions.length - 1);
    var sol = res.solutions[state.activeSolutionIdx] || res.solutions[0];
    var solMeta = sol._runMeta || res;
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

    var tabs = '<div class="sol-tabs" id="genActionBar">' + res.solutions.map(function (s, i) {
      var sObj = (s.evaluation && s.evaluation.objective_score !== undefined) ? s.evaluation.objective_score : s.objective_value;
      var rmSpan = res.solutions.length > 1
        ? ('<span class="sol-tab-rm" data-rm-sol="' + i + '" title="' + escapeHtml(tr('إغلاق هذا الجدول', 'Close this tab')) + '">×</span>')
        : '';
      var sLbl = s.custom_label ? escapeHtml(s.custom_label) : (tr('الجدول #', 'Schedule #') + s.solution_index);
      var renSpan = '<span class="rename-btn" data-rename-sol="' + i + '" title="' + escapeHtml(tr('تعديل اسم الجدول', 'Rename schedule')) + '">✏️</span>';
      return '<button type="button" class="' + (i === state.activeSolutionIdx ? 'active' : '') + '" data-sol-idx="' + i + '">' + sLbl + ' (' + tr('ضرر: ', 'pen: ') + sObj + ' · ' + tr('3+ متتالي: ', '3+: ') + s.evaluation.students_with_3plus_consecutive_days + ')' + renSpan + rmSpan + '</button>';
    }).join('') +
      (res.solutions.length > 1 ? (' <button type="button" id="clearGenSolsBtn" style="background:#fdecec;color:#b42318;">' + tr('🗑️ مسح الكل', '🗑️ Clear All') + '</button>') : '') +
      ' <button type="button" id="continueOptBtn" style="background:#0369a1;color:#fff;">' + tr('🔄 استكمال التحسين من هذا الجدول', '🔄 Continue Optimizing') + '</button>' +
      ' <button type="button" id="genPortalShareBtn" style="background:#0f766e;color:#fff;">' + tr('🎓 رابط بوابة الطلاب', '🎓 Student Portal Link') + '</button>' +
      ' <button type="button" id="sendToCompareBtn" class="btn-subtle">' + tr('⚖️ إرسال للمقارنة', '⚖️ Send to Compare') + '</button>' +
      ' <button type="button" id="exportGenXlsx" class="btn-subtle">' + tr('📊 Excel', '📊 Excel') + '</button>' +
      ' <button type="button" id="exportGenCsv" class="btn-subtle">' + tr('📄 CSV', '📄 CSV') + '</button>' +
      ' <button type="button" id="printGenBtn" class="btn-subtle">' + tr('🖨️ طباعة / PDF', '🖨️ Print / PDF') + '</button>' +
      ' <button type="button" id="genRefreshEvalBtn" class="btn-subtle">' + tr('🔄 تحديث التقييم', '🔄 Refresh Eval') + '</button></div>';

    var currentObj = ev.objective_score !== undefined ? ev.objective_score : sol.objective_value;
    var metrics = buildScheduleSummaryMetrics(ev, currentObj);

    // Combine eligible dates from solver + any dates currently in schedule
    var genTwoP = scheduleHasPeriods(sol.schedule || {});
    if (!sol._extraDates) sol._extraDates = [];
    var extraDateSet = new Set(sol._extraDates);
    var genByDate = buildByDateMap(sol.schedule || {});
    var genBySlot = genTwoP ? buildBySlotMap(sol.schedule || {}) : {};
    var allEligibleSet = {};
    (solMeta.eligible_dates || res.eligible_dates || []).forEach(function (d) { allEligibleSet[d] = true; });
    Object.keys(genByDate).forEach(function (d) { allEligibleSet[d] = true; });
    sol._extraDates.forEach(function (d) { if (d) allEligibleSet[d] = true; });
    var sortedEligibleDates = Object.keys(allEligibleSet).sort();

    var showCounts = !!(state.showCourseCounts || getMaxStudentsPerDay());
    var cCounts = ev.course_student_counts || {};
    var dailyLoads = ev.daily_student_loads || {};
    var slotLoads = ev.slot_student_loads || {};
    var genHardConfMap = {};
    var genWarnConfMap = {};
    (ev.conflicts || []).forEach(function (cf) {
      var targetMap = cf.same_day_forbidden ? genWarnConfMap : genHardConfMap;
      if (!targetMap[cf.course_a]) targetMap[cf.course_a] = [];
      if (!targetMap[cf.course_b]) targetMap[cf.course_b] = [];
      targetMap[cf.course_a].push(cf.course_b + ' (' + cf.affected_students + ')');
      targetMap[cf.course_b].push(cf.course_a + ' (' + cf.affected_students + ')');
    });
    var renderGenPill = function (c) {
      var cnt = cCounts[c] !== undefined ? cCounts[c] : 0;
      var cntSpan = showCounts ? ' <span class="course-cnt-subtle">(' + cnt + ')</span>' : '';
      var isHard = !!(genHardConfMap[c] && genHardConfMap[c].length);
      var isWarn = !isHard && !!(genWarnConfMap[c] && genWarnConfMap[c].length);
      var cls = 'course-pill' + (isHard ? ' conflict-pill' : (isWarn ? ' conflict-pill-warn' : ''));
      var tip = isHard
        ? tr('⚠️ تعارض في نفس الفترة مع: ' + genHardConfMap[c].join('، ') + ' · اسحب المادة لنقلها وحل التعارض', '⚠️ Same-period conflict with: ' + genHardConfMap[c].join(', ') + ' · Drag to resolve')
        : (isWarn
          ? tr('⚡ مخالفة صعوبة فترتين مع: ' + genWarnConfMap[c].join('، ') + ' (لا يُسمح بمادة صعبة أو متوسط+متوسط في نفس اليوم حتى لو بفترتين)', '⚡ Two-period difficulty policy violation with: ' + genWarnConfMap[c].join(', ') + ' (hard+any or medium+medium not allowed same day)')
          : tr('اسحب المادة لنقلها · اضغط لتمييز المواد المتعارضة', 'Drag to move · Click to highlight conflicts'));
      var icon = isHard ? '⚠️ ' : (isWarn ? '⚡ ' : '');
      return '<span class="' + cls + '" draggable="true" data-drag-course="' + escapeHtml(c) + '" title="' + escapeHtml(tip) + '">' + icon + escapeHtml(c) + cntSpan + '</span>';
    };
    var rowsHtml = sortedEligibleDates.map(function (d) {
      var dayCourses = genByDate[d] || [];
      var dayHasHard = dayCourses.some(function (c) { return !!(genHardConfMap[c] && genHardConfMap[c].length); });
      var dayHasWarn = !dayHasHard && dayCourses.some(function (c) { return !!(genWarnConfMap[c] && genWarnConfMap[c].length); });
      var dayRowConfCls = dayHasHard ? ' has-conflict-day' : (dayHasWarn ? ' has-warn-day' : '');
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
        return '<tr class="drop-row' + dayRowConfCls + '" data-gen-day-row="' + escapeHtml(d) + '">' + dayCell +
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
      return '<tr class="drop-row' + dayRowConfCls + '" data-drop-date="' + escapeHtml(d) + '">' + dayCell + '<td>' + coursesHtml + '</td>' + totTd + '</tr>';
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
          ((sol._impactHidden && (sol._lastImpact || sol._totalImpact)) ? '<button type="button" id="genImpactShowBtn" class="btn-subtle">' + tr('📊 إظهار أثر التعديل', '📊 Show Edit Impact') + '</button>' : '') +
          renderTableSearchHtml('gen') +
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
      '<h3>' + (sol.custom_label ? escapeHtml(sol.custom_label) : (tr('الجدول المقترح (البديل #', 'Proposed Schedule (Option #') + sol.solution_index + ')')) + renderConflictStatusPill(ev.conflict_pair_count) + '</h3>' +
      toolbarHtml +
      renderImpactBannerHtml(sol, 'gen') + '<div class="pair-intersect-banner hidden"></div>' + renderCourseBreakdownHtml(ev, sol._prevEval || null, 'gen') + '<table><tr><th>' + tr('اليوم', 'Day') + '</th><th>' + tr('التاريخ', 'Date') + '</th>' + (genTwoP ? ('<th>' + tr('الفترة الأولى', 'Period 1') + '</th><th class="swap-col" title="' + tr('تبديل الفترتين', 'Swap Periods') + '">⇄</th><th>' + tr('الفترة الثانية', 'Period 2') + '</th>') : ('<th>' + tr('المواد المجدولة بالتوازي', 'Scheduled Courses') + '</th>' + (showCounts ? '<th>' + tr('إجمالي الطلاب', 'Total Students') + '</th>' : ''))) + '</tr>' + rowsHtml + '</table>' +
      '<details class="gen-manual-acc"><summary><span>' + tr('✏️ نقل مادة أو تبديل يومين بالقوائم (اختياري — يمكنك السحب والإفلات مباشرة في الجدول أعلاه)', '✏️ Move Course / Swap Days via Dropdowns (optional — you can drag & drop directly above)') + '</span><span class="bd-sum-cta">' + tr('فتح الأدوات', 'Expand') + ' <span class="bd-chevron">▾</span></span></summary>' +
      '<div class="gen-manual-acc-body"><div class="manual-edit-box" style="margin:6px 0 0;">' +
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
      '<span id="manualEditMsg" class="muted" style="display:block;margin-top:8px;"></span></div></div></details>' +
      '<h3>' + tr('حالات الطلاب الأكثر ضغطًا في هذا البديل (اضغط «عرض الجدول» لأي طالب)', 'Most Pressured Students in This Schedule (click View for any student)') + '</h3>' + renderWorstStudentsHtml(ev.all_student_cases || ev.worst_student_cases, 'genStudentSearch');

    if ($('manualEditDate') && sortedCourseNames.length) {
      $('manualEditDate').value = sol.schedule[sortedCourseNames[0]] || sortedEligibleDates[0] || '';
    }

    bindStudentTableInteractions('genStudentSearch', $('generateResult'), ev.all_student_cases || ev.worst_student_cases, sol.schedule);
    bindConsecDrilldowns($('generateResult'), ev, sol.schedule);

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
        var prevEvObj = sol.evaluation;
        sol._history.push({ schedule: prevSnapshot, evaluation: prevEvObj });
        sol._redo = [];
        sol.schedule = updated;
        sol.by_date = buildByDateMap(updated);
        sol.evaluation = newEv;
        sol._prevEval = prevEvObj;
        sol._lastImpact = computeEditImpact(prevEvObj, newEv, prevSnapshot, updated);
        sol._totalImpact = computeEditImpact(sol._originalEval, newEv, sol._originalSchedule, updated);
        sol._impactHidden = false;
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
        var prevEvObj = sol.evaluation;
        sol._history.push({ schedule: prevSnapshot, evaluation: prevEvObj });
        sol._redo = [];
        sol.schedule = updated;
        sol.by_date = buildByDateMap(updated);
        sol.evaluation = newEv;
        sol._prevEval = prevEvObj;
        sol._lastImpact = computeEditImpact(prevEvObj, newEv, prevSnapshot, updated);
        sol._totalImpact = computeEditImpact(sol._originalEval, newEv, sol._originalSchedule, updated);
        sol._impactHidden = false;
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

    if ($('undoEditBtn')) $('undoEditBtn').onclick = function () { if (!sol._history || !sol._history.length) return; sol._redo.push({ schedule: Object.assign({}, sol.schedule), evaluation: sol.evaluation }); var last = sol._history.pop(); sol.schedule = last.schedule; sol.by_date = buildByDateMap(last.schedule); sol.evaluation = last.evaluation; sol._prevEval = null; if (!sol._history.length) { sol._lastImpact = null; sol._totalImpact = null; sol._impactHidden = false; } else { sol._totalImpact = computeEditImpact(sol._originalEval, sol.evaluation, sol._originalSchedule, sol.schedule); sol._lastImpact = sol._totalImpact; sol._impactMode = 'total'; } renderGeneratedSolutions(); };
    if ($('redoEditBtn')) $('redoEditBtn').onclick = function () { if (!sol._redo || !sol._redo.length) return; var prevEv = sol.evaluation, prevSc = Object.assign({}, sol.schedule); sol._history.push({ schedule: prevSc, evaluation: prevEv }); var nxt = sol._redo.pop(); sol.schedule = nxt.schedule; sol.by_date = buildByDateMap(nxt.schedule); sol.evaluation = nxt.evaluation; sol._prevEval = prevEv; sol._lastImpact = computeEditImpact(prevEv, sol.evaluation, prevSc, sol.schedule); sol._totalImpact = computeEditImpact(sol._originalEval, sol.evaluation, sol._originalSchedule, sol.schedule); sol._impactHidden = false; renderGeneratedSolutions(); };
    if ($('resetEditBtn')) $('resetEditBtn').onclick = function () { if (!sol._originalSchedule) return; sol._history = []; sol._redo = []; sol.schedule = Object.assign({}, sol._originalSchedule); sol.by_date = buildByDateMap(sol.schedule); sol.evaluation = sol._originalEval; sol._prevEval = null; sol._lastImpact = null; sol._totalImpact = null; sol._impactHidden = false; renderGeneratedSolutions(); };

    document.querySelectorAll('[data-rm-sol]').forEach(function (sp) {
      sp.onclick = function (ev) {
        ev.stopPropagation();
        var rmIdx = Number(sp.getAttribute('data-rm-sol'));
        if (!res.solutions || res.solutions.length <= 1) return;
        res.solutions.splice(rmIdx, 1);
        if (state.activeSolutionIdx >= res.solutions.length) state.activeSolutionIdx = res.solutions.length - 1;
        else if (rmIdx < state.activeSolutionIdx) state.activeSolutionIdx--;
        renderGeneratedSolutions();
      };
    });
    if ($('clearGenSolsBtn')) {
      $('clearGenSolsBtn').onclick = function () {
        state.generatedResult = null;
        state.activeSolutionIdx = 0;
        $('generateResult').innerHTML = '';
        if ($('genBgSearchNote')) $('genBgSearchNote').classList.add('hidden');
      };
    }
    document.querySelectorAll('[data-rename-sol]').forEach(function (sp) { sp.onclick = function (ev) { ev.stopPropagation(); var ri = Number(sp.getAttribute('data-rename-sol')), tSol = res.solutions[ri]; if (!tSol) return; var nn = prompt(tr('أدخل الاسم الجديد للجدول:', 'Enter new schedule name:'), tSol.custom_label || (tr('الجدول #', 'Schedule #') + tSol.solution_index)); if (nn !== null && nn.trim()) { tSol.custom_label = nn.trim(); renderGeneratedSolutions(); } }; });
    document.querySelectorAll('[data-sol-idx]').forEach(function (b) { b.onclick = function (ev) { if (ev.target && ev.target.closest && (ev.target.closest('[data-rm-sol]') || ev.target.closest('[data-rename-sol]'))) return; state.activeSolutionIdx = Number(b.getAttribute('data-sol-idx')); renderGeneratedSolutions(); }; });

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
        label: sol.custom_label || (tr('جدول المحرك (البديل #', 'Generated (Option #') + sol.solution_index + ')'),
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
        exportScheduleXlsx(sol.schedule, sol.custom_label || (tr('جدول الامتحانات المقترح — البديل #', 'Proposed Exam Schedule — Option #') + sol.solution_index), ev.course_student_counts || {}, false);
      };
    }
    if ($('printGenBtn')) {
      $('printGenBtn').onclick = function () {
        printPrettySchedule(genTwoP ? genBySlot : genByDate, ev, sol.custom_label || (tr('جدول الامتحانات المقترح — البديل #', 'Proposed Exam Schedule — Option #') + sol.solution_index), false);
      };
    }
    bindImpactBannerControls(sol, 'gen', renderGeneratedSolutions);
    bindTableSearch($('generateResult'), 'gen', sol.schedule || {}, 'data-drag-course');
    bindCourseBreakdown($('generateResult'), ev, sol.schedule || {}, 'gen', 'data-drag-course');
    if ($('genPortalShareBtn')) {
      $('genPortalShareBtn').onclick = function () {
        if (window.PortalShare) {
          window.PortalShare.open(sol.schedule, state.registrations, state.examRequired, getNonStudyHolidays(), sol.custom_label || (tr('جدول الامتحانات — البديل #', 'Exam Schedule — Option #') + sol.solution_index));
        }
      };
    }
    if ($('manualEditCourse') && $('manualEditDate')) {
      $('manualEditCourse').onchange = function () {
        var c = $('manualEditCourse').value;
        if (sol.schedule[c]) $('manualEditDate').value = sol.schedule[c];
      };
      attachSelectSearch($('manualEditCourse'), tr('🔍 ابحث باسم المادة...', '🔍 Search course...'), false);
    }
    if ($('genRefreshEvalBtn')) {
      $('genRefreshEvalBtn').onclick = function () {
        try {
          readTargetsFromUI();
          var genEvalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: scheduleHasPeriods(sol.schedule) });
          sol.evaluation = window.Core.evaluateSchedule(
            sol.schedule, state.registrations, state.difficulties, state.examRequired,
            getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), genEvalOpts
          );
          renderGeneratedSolutions();
        } catch (err) {
          alert(err.message || String(err));
        }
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
    var stopDefTxt = tr('⏹ إيقاف واستلام أفضل حل', '⏹ Stop & Deliver Best Schedule');
    $('stopGenerate').classList.toggle('hidden', !running);
    $('stopGenerate').disabled = false;
    $('stopGenerate').textContent = stopDefTxt;
    if ($('liveStopGenerateBtn')) {
      $('liveStopGenerateBtn').disabled = false;
      $('liveStopGenerateBtn').textContent = stopDefTxt;
    }
    if (!running && $('liveSnapRow')) $('liveSnapRow').classList.add('hidden');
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
    var liveHasC3 = (progress.live_hard_c3 !== null && progress.live_hard_c3 !== undefined && Number(progress.live_hard_c3) > 0);
    var qualFmt = liveHasC3 ? tr('غير متاح (قيد الإصلاح)', 'N/A (fixing C3)') : ((progress.live_quality_index !== null && progress.live_quality_index !== undefined) ? (Number(progress.live_quality_index).toFixed(1) + '%') : null);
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
    if ($('livePhaseHeader')) {
      $('livePhaseHeader').innerHTML = '<b>⏳ ' + escapeHtml(phaseTxt) + '</b> <span class="muted">(' + modeTxt + ')</span>';
    }
    if ($('liveProgressBody')) {
      $('liveProgressBody').innerHTML =
        '<div class="live-stats">' +
          '<div class="ls-card"><span class="ls-lbl">' + tr('الوقت المنقضي', 'Elapsed') + '</span><b class="ls-val">' + elapsedFmt + tr(' ث', 's') + '</b></div>' +
          '<div class="ls-card"><span class="ls-lbl">' + tr('منذ آخر تحسّن', 'Since Last Imp.') + '</span><b class="ls-val">' + sinceLast + tr(' ث', 's') + '</b></div>' +
          '<div class="ls-card"><span class="ls-lbl">' + tr('أفضل نقاط ضرر', 'Best Penalty') + '</span><b class="ls-val">' + objTxt + '</b></div>' +
          (qualFmt !== null ? '<div class="ls-card"><span class="ls-lbl">' + tr('مؤشر الجودة العام', 'Global Quality') + '</span><b class="ls-val">' + qualFmt + '</b></div>' : '') +
          '<div class="ls-card"><span class="ls-lbl">' + tr('محاولات مفحوصة', 'Moves Tested') + '</span><b class="ls-val">' + ((progress.moves_evaluated || 0).toLocaleString()) + '</b></div>' +
        '</div>';
    }
    if ($('liveSnapRow')) {
      $('liveSnapRow').classList.toggle('hidden', !progress.has_live_snapshot);
      if ($('liveSnapStatus')) $('liveSnapStatus').textContent = state._lastLiveSnapMsg || '';
    }
    if ($('liveProgressFooter')) {
      $('liveProgressFooter').innerHTML =
        '<div class="conv-banner conv-' + escapeHtml(conv) + '">' + escapeHtml(convMsg) + '</div>' +
        '<div class="live-dhikr">✨ ' + tr('اغتنم وقت الانتظار:', 'While waiting:') + ' <b>' + escapeHtml(getLiveDhikr(progress.elapsed_seconds || 0)) + '</b></div>';
    }
  }

  if ($('liveStopGenerateBtn')) {
    $('liveStopGenerateBtn').onclick = function () {
      if ($('stopGenerate')) $('stopGenerate').click();
    };
  }
  if ($('takeLiveSnapshotBtn')) {
    $('takeLiveSnapshotBtn').onclick = function () {
      if (!window.SolverClient || typeof window.SolverClient.getLiveSnapshot !== 'function') return;
      var snap = window.SolverClient.getLiveSnapshot();
      if (!snap || !snap.schedule) return;
      try {
        readTargetsFromUI();
        var evalOpts = Object.assign({}, getEvalOptions(), { twoPeriodMode: !!snap.two_period_mode || scheduleHasPeriods(snap.schedule) });
        var snapEv = window.Core.evaluateSchedule(
          snap.schedule, state.registrations, state.difficulties, state.examRequired,
          getNonStudyHolidays(), state.difficultyTargets, state.courseTargets, getMaxStudentsPerDay(), evalOpts
        );
        var lbl = tr(
          'لقطة حية (ثانية ' + Math.round(snap.elapsed_seconds || 0) + ' · ضرر ' + snapEv.objective_score + ')',
          'Live Snapshot (' + Math.round(snap.elapsed_seconds || 0) + 's · pen ' + snapEv.objective_score + ')'
        );
        state.comparedSchedules.push({ label: lbl, data: snapEv, schedule: snap.schedule });
        state.activeCompareIdx = state.comparedSchedules.length - 1;
        renderComparisonTable();
        renderEvaluationDetail(state.comparedSchedules[state.activeCompareIdx]);
        state._lastLiveSnapMsg = tr('✓ أُرسلت «' + lbl + '» إلى تبويب المقارنة — البحث مستمر في الخلفية.', '✓ Sent "' + lbl + '" to Compare tab — search is still running.');
        if ($('liveSnapStatus')) $('liveSnapStatus').textContent = state._lastLiveSnapMsg;
      } catch (err) {
        if ($('liveSnapStatus')) $('liveSnapStatus').textContent = '⚠️ ' + (err.message || String(err));
      }
    };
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
      if ($('liveStopGenerateBtn')) { $('liveStopGenerateBtn').disabled = true; $('liveStopGenerateBtn').textContent = $('stopGenerate').textContent; }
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
    if ($('liveStopGenerateBtn')) { $('liveStopGenerateBtn').disabled = true; $('liveStopGenerateBtn').textContent = $('stopGenerate').textContent; }
    window.SolverClient.stopScheduleSearch(false);
    if (stopRetryTimer) clearTimeout(stopRetryTimer);
    stopRetryTimer = setTimeout(function () {
      if (state.isGenerating && $('stopGenerate')) {
        stopForceMode = true;
        $('stopGenerate').disabled = false;
        $('stopGenerate').textContent = tr('⏹ إيقاف إجباري فوري (اضغط مجددًا)', '⏹ Force Stop Now (Click Again)');
        if ($('liveStopGenerateBtn')) { $('liveStopGenerateBtn').disabled = false; $('liveStopGenerateBtn').textContent = $('stopGenerate').textContent; }
      }
    }, 1000);
  };

  var baseDocumentTitle = document.title || 'المُجدول — Smart Scheduler';
  function clearDoneTitleBadge() {
    if (document.title && document.title.indexOf('✅ ') === 0) {
      document.title = baseDocumentTitle;
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) clearDoneTitleBadge();
  });
  window.addEventListener('focus', clearDoneTitleBadge);

  var sharedAudioCtx = null;
  function unlockSearchAudio() { try { var AudioCtx = window.AudioContext || window.webkitAudioContext; if (!AudioCtx) return; if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') sharedAudioCtx = new AudioCtx(); if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume(); } catch (_e) {} }
  function playSearchCompleteChime() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext; if (!AudioCtx) return;
      var ctx = (sharedAudioCtx && sharedAudioCtx.state !== 'closed') ? sharedAudioCtx : new AudioCtx(); if (ctx.state === 'suspended') ctx.resume();
      var now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach(function (freq, idx) { var osc = ctx.createOscillator(), gain = ctx.createGain(); osc.type = 'sine'; osc.frequency.setValueAtTime(freq, now + idx * 0.13); gain.gain.setValueAtTime(0.001, now + idx * 0.13); gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.13 + 0.03); gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.38); osc.connect(gain); gain.connect(ctx.destination); osc.start(now + idx * 0.13); osc.stop(now + idx * 0.13 + 0.4); });
    } catch (_e) {}
  }
  var searchToastTimer = null;
  function showSearchDoneToast(titleTxt, bodyTxt) { var toast = $('searchDoneToast'); if (!toast) return; if ($('searchDoneToastTitle')) $('searchDoneToastTitle').textContent = titleTxt; if ($('searchDoneToastBody')) $('searchDoneToastBody').textContent = bodyTxt; toast.classList.remove('hidden'); if (searchToastTimer) clearTimeout(searchToastTimer); searchToastTimer = setTimeout(function () { toast.classList.add('hidden'); }, 10000); }
  if ($('searchDoneToastClose') && $('searchDoneToast')) $('searchDoneToastClose').onclick = function () { $('searchDoneToast').classList.add('hidden'); };
  function notifySearchComplete(result) {
    var reason = result && result.termination_reason ? String(result.termination_reason) : ''; if (reason === 'USER_STOPPED' || reason === 'USER_STOP') return;
    playSearchCompleteChime();
    var bestSol = (result && result.solutions && result.solutions.length) ? result.solutions[0] : null;
    var penTxt = bestSol ? (tr('نقاط الضرر: ', 'Penalty: ') + (bestSol.objective_value !== undefined ? bestSol.objective_value : '—')) : tr('اكتمل البحث', 'Search finished');
    var titleTxt = tr('✅ انتهى البحث في المُجدول', '✅ Smart Scheduler Search Complete');
    var bodyTxt = bestSol ? (penTxt + ' · ' + tr('تعارضات: ', 'Conflicts: ') + (bestSol.evaluation ? bestSol.evaluation.conflict_pair_count : 0) + ' · ' + tr('أيام: ', 'Days: ') + (bestSol.evaluation ? bestSol.evaluation.scheduled_days : '—')) : (result && result.message ? result.message : tr('اضغط لمراجعة النتيجة.', 'Review the result.'));
    showSearchDoneToast(titleTxt, bodyTxt);
    if (document.hidden) { baseDocumentTitle = document.title.replace(/^✅\s+[^—]+—\s*/, '') || baseDocumentTitle; document.title = '✅ ' + tr('انتهى البحث', 'Done') + ' — ' + baseDocumentTitle; }
    try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { var n = new Notification(titleTxt, { body: bodyTxt }); n.onclick = function () { try { window.focus(); } catch (_e) {} n.close(); }; } } catch (_e) {}
  }

  $('runGenerate').onclick = function () {
    unlockSearchAudio();
    try {
      if (!state.registrations) throw new Error(tr('استورد بيانات الطلاب أولًا من تبويب بيانات الطلاب والمواد.', 'Please import student registrations first.'));
      if (!$('start').value) throw new Error(tr('يرجى تحديد تاريخ البداية أولًا من تبويب إعداد التقويم.', 'Please select a start date first in the Calendar Setup tab.'));
      readCourseSettings();
      readTargetsFromUI();
      if (state.generatedResult && state.generatedResult.solutions && state.generatedResult.solutions.length) {
        if ($('genBgSearchNote')) {
          $('genBgSearchNote').innerHTML = '<div>⏳ <b>' + tr('البحث الجديد يعمل في الخلفية الآن — يمكنك تصفح الجداول الحالية وفتح جداول الطلاب بحرية، وعند انتهاء البحث سيُضاف الجدول الجديد كتبويب جديد بجوار الجداول السابقة.', 'New search is running in the background — you can freely inspect current schedules & students; new results will be added as new tabs alongside existing ones.') + '</b></div>';
          $('genBgSearchNote').classList.remove('hidden');
        }
      } else {
        $('generateResult').innerHTML = '';
        if ($('genBgSearchNote')) $('genBgSearchNote').classList.add('hidden');
      }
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
        fairness_mode: ($('fairnessMode') && $('fairnessMode').value === 'progressive') ? 'progressive' : 'standard',
        student_weights: getActiveStudentWeights(),
        two_period_mode: !!($('twoPeriodMode') && $('twoPeriodMode').checked),
        two_period_cap: getTwoPeriodCap(),
        allow_easy_medium_same_day: !!($('twoPeriodMode') && $('twoPeriodMode').checked && getTwoPeriodCap() !== 'strict_ee'),
        two_period_penalty_mode: ($('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency'),
        extra_span_days: Number($('extraSpanDays').value) || 0,
        auto_stop_plateau_seconds: (unlimited && $('autoStopPlateau') && $('autoStopPlateau').checked) ? Math.max(5, Number($('plateauSeconds') ? $('plateauSeconds').value : 35) || 35) : 0,
        max_students_per_day: getMaxStudentsPerDay(),
        initial_schedule: state.skipWarmStartOnce ? null : (state.warmStartSchedule || null),
        seed: ($('solverSeed') && $('solverSeed').value.trim()) ? Number($('solverSeed').value) : null,
        parallel_workers: ($('parallelWorkers') && $('parallelWorkers').value.trim()) ? Number($('parallelWorkers').value) : null
      };
      state.skipWarmStartOnce = false;
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { Notification.requestPermission(); } catch (_e) {}
      }
      setGeneratingUI(true);
      state._lastLiveSnapMsg = '';
      renderLiveProgress({ phase: 'initializing', elapsed_seconds: 0, improvements_count: 0, moves_evaluated: 0 }, unlimited);

      window.SolverClient.startScheduleSearch(
        payload,
        function (progress) { renderLiveProgress(progress, unlimited); },
        function (result) {
          setGeneratingUI(false);
          if ($('genBgSearchNote')) $('genBgSearchNote').classList.add('hidden');
          state.genRunCounter = (state.genRunCounter || 0) + 1;
          var runMeta = {
            status: result.status,
            message: result.message,
            mode: result.mode,
            span_status: result.span_status,
            termination_reason: result.termination_reason,
            eligible_dates: result.eligible_dates || [],
            eligible_date_count: result.eligible_date_count,
            min_span_found: result.min_span_found,
            min_span_end_date: result.min_span_end_date,
            warm_start_warnings: result.warm_start_warnings || [],
            two_period_mode: result.two_period_mode
          };
          var newSols = (result.solutions || []).map(function (s) {
            s._runMeta = runMeta;
            return s;
          });
          var prevSols = (state.generatedResult && state.generatedResult.solutions) ? state.generatedResult.solutions : [];
          if (newSols.length && prevSols.length) {
            var maxIdx = prevSols.reduce(function (m, x) { return Math.max(m, Number(x.solution_index) || 0); }, 0);
            newSols.forEach(function (s, k) { s.solution_index = maxIdx + k + 1; });
            var firstNewPos = prevSols.length;
            result.solutions = prevSols.concat(newSols);
            state.generatedResult = result;
            state.activeSolutionIdx = firstNewPos;
          } else if (newSols.length) {
            result.solutions = newSols;
            state.generatedResult = result;
            state.activeSolutionIdx = 0;
          } else if (prevSols.length) {
            if ($('genBgSearchNote')) {
              $('genBgSearchNote').innerHTML = '<div class="danger">⚠️ ' + escapeHtml(result.message || tr('لم يعثر البحث الجديد على حل صالح — تم الاحتفاظ بجداولك السابقة.', 'New search found no feasible schedule — previous schedules were preserved.')) + '</div>';
              $('genBgSearchNote').classList.remove('hidden');
            }
          } else {
            state.generatedResult = result;
            state.activeSolutionIdx = 0;
          }
          renderGeneratedSolutions();
          checkAutosave();
          notifySearchComplete(result);
          if (typeof state._tutAfterGenCb === 'function') { var cbT = state._tutAfterGenCb; state._tutAfterGenCb = null; setTimeout(cbT, 200); }
        },
        function (err) {
          setGeneratingUI(false);
          if (state.generatedResult && state.generatedResult.solutions && state.generatedResult.solutions.length) {
            if ($('genBgSearchNote')) {
              $('genBgSearchNote').innerHTML = '<div class="danger">⚠️ ' + escapeHtml(err && err.message ? err.message : String(err)) + '</div>';
              $('genBgSearchNote').classList.remove('hidden');
            }
          } else {
            if ($('genBgSearchNote')) $('genBgSearchNote').classList.add('hidden');
            showError('generateResult', err);
          }
        }
      );
    } catch (e) {
      setGeneratingUI(false);
      showError('generateResult', e);
    }
  };

  // Interactive Tutorial Center & Demo Sandbox Hookup (js/tutorial.js + js/demo_data.js)
  if ($('quickStartDemoTourBtn')) $('quickStartDemoTourBtn').onclick = function () { if (window.InteractiveTutorial) window.InteractiveTutorial.startTour('full', 0, true); else loadDemoDatasetIntoApp(); };
  if ($('exitDemoBtn')) $('exitDemoBtn').onclick = function () { if (window.InteractiveTutorial) window.InteractiveTutorial.close(); state.isDemoMode = false; clearActiveSession(); syncDataPresenceUI(); };
  if (window.InteractiveTutorial && typeof window.InteractiveTutorial.init === 'function') {
    window.InteractiveTutorial.init({
      hasRegistrations: function () { return !!(state.registrations && Object.keys(state.registrations).length); },
      isDemoMode: function () { return !!state.isDemoMode; },
      hasGeneratedSchedule: function () { return !!(state.generatedResult && state.generatedResult.solutions && state.generatedResult.solutions.length); },
      loadDemoData: loadDemoDatasetIntoApp,
      clearDemoData: function () { state.isDemoMode = false; clearActiveSession(); syncDataPresenceUI(); },
      runQuickDemoSearch: function (onDoneCb) {
        if (!state.registrations) return;
        var prevTime = $('timeLimit') ? $('timeLimit').value : '60', prevUnlim = $('unlimitedTime') ? $('unlimitedTime').checked : false;
        if ($('unlimitedTime')) { $('unlimitedTime').checked = false; syncUnlimitedTimeUI(); }
        if ($('timeLimit')) $('timeLimit').value = '3';
        state._tutAfterGenCb = function () { if ($('timeLimit')) $('timeLimit').value = prevTime; if ($('unlimitedTime')) { $('unlimitedTime').checked = prevUnlim; syncUnlimitedTimeUI(); } if (typeof onDoneCb === 'function') onDoneCb(); };
        if ($('runGenerate')) $('runGenerate').click();
      }
    });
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
      updateGenAccordionBadges();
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
  var footerDhikrIdx = 0, footerDhikrHovered = false;
  function rotateFooterDhikrSmooth() { var el = $('footerDhikr'); if (!el) return; el.classList.add('fading'); setTimeout(function () { footerDhikrIdx = (footerDhikrIdx + 1) % ADHKAR_LIST.length; el.textContent = '✨ ' + ADHKAR_LIST[footerDhikrIdx]; el.classList.remove('fading'); }, 300); }
  if ($('footerDhikr')) { $('footerDhikr').onclick = rotateFooterDhikrSmooth; $('footerDhikr').addEventListener('mouseenter', function () { footerDhikrHovered = true; }); $('footerDhikr').addEventListener('mouseleave', function () { footerDhikrHovered = false; }); setInterval(function () { if (!footerDhikrHovered && !document.hidden) rotateFooterDhikrSmooth(); }, 30000); }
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
      '<table id="genScheduleTable"><thead><tr><th>' + tr('اليوم', 'Day') + '</th><th>' + tr('التاريخ', 'Date') + '</th>' + (hasP ? '<th>' + tr('الفترة', 'Period') + '</th>' : '') + '<th>' + tr('المواد المجدولة بالتوازي', 'Scheduled Courses') + '</th>' + (showC ? '<th>' + tr('إجمالي الطلاب', 'Total Students') + '</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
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
    data_p: 'Upload student enrollment records (Excel or CSV). All courses default to requiring a written exam — you can uncheck any non-written course manually below (courses without dates in a dated sheet are flagged for your review).',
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
    h3_course_settings: 'Course Settings',
    demo_banner_txt: '✨ You are viewing a realistic anonymized demo dataset (246 synthetic students · 52 courses).',
    btn_exit_demo: '🗑️ Clear & Use My Real Data',
    lbl_or_try: 'or',
    btn_quick_demo_tour: '✨ Start interactive tour with demo data',
    sm_bar_title: '👥 Student Registrations & Levels',
    sm_bar_sub: 'Edit a student’s courses, add a late transfer, remove a withdrawn student, assign/delete levels, or export the updated sheet.',
    btn_student_mgr: '👥 Manage Student Registrations & Levels',
    hint_extra_span: 'Extra rest days added beyond the shortest feasible span to spread exams and reduce consecutives (Auto End Date mode only).',
    lbl_cal_brush: 'Clicking a day adds:',
    btn_brush_study: '☀️ Regular Holiday (Counts as study)',
    btn_brush_nonstudy: '🎉 Non-Study Holiday (e.g., Eid)',
    lbl_tp_cap: 'Same-Day Difficulty Cap (across 2 periods)',
    opt_tp_cap_ee: 'Strict — Easy + Easy only',
    opt_tp_cap_em: 'Strict+ — Up to Easy + Medium',
    opt_tp_cap_flex: 'Flexible — Up to Easy+Hard & Medium+Medium',
    opt_tp_cap_open: 'Open (Extreme Compression) — Up to Hard + Hard',
    opt_tp_realistic: 'Realistic — Matches Visible Penalty (no extra deterrence)',
    hint_tp_realistic: 'ℹ️ In this mode, the solver optimizes strictly for the exact visible penalty (+30/+45) without extra deterrence, so more students may receive two same-day exams if it significantly relieves the rest of the cohort.',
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
    lbl_reason: 'Reason',
    hint_reason: 'Saved in the audit trail for documentation only.',
    btn_add_ov: 'Add Manual Override',
    h3_sameday: 'Same-Day Groups',
    p_sameday: 'Courses in a group are scheduled on the exact same day. No conflict may exist inside a group.',
    btn_add_sameday: 'Create Same-Day Group',
    h3_date_constraints: 'Course-Specific Day Constraints (Pin or Date Range)',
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
    btn_refresh_cmp: '🔄 Refresh Evaluations',
    btn_clear_cmp: 'Clear Comparison List',
    opt_pw_auto: 'Auto by device (Recommended)',
    opt_pw_1: 'Quiet (1) — Older PCs & highest Seed consistency',
    opt_pw_2: 'Balanced (2) — Good speed, moderate CPU',
    opt_pw_3: 'High (3) — Fast search, leaves 1 core free',
    opt_pw_4: 'Maximum Speed (4) — Full CPU utilization',
    lbl_enable_senior: 'Enable Graduating / Level Priority',
    lbl_enable_special: 'Enable Special-Needs Priority',
    lbl_unlimited_short: 'Unlimited Search (until I click Stop)',
    acc_policies_title: '⚖️ Schedule Policies & Constraints',
    acc_engine_title: '⚙️ Engine Options',
    btn_mask_prio_names: '🙈 Hide Names Here',
    btn_live_snap: '📸 Send Current Best to Compare (Keep Searching)',
    btn_quick_warm: '📂 Optimize Existing Schedule',
    btn_view_lvl: '👁️ View Students',
    opt_sw_100x: 'Absolute — Zero Penalty (100×) — Full priority for 1–3 critical cases',
    day_sun: 'Sunday',
    day_mon: 'Monday',
    day_tue: 'Tuesday',
    day_wed: 'Wednesday',
    day_thu: 'Thursday',
    day_fri: 'Friday',
    cal_h2: 'Calendar Setup',
    cal_p: 'Choose fixed or auto exam period, set weekly off days, then click or drag directly on the interactive calendar to add or remove exceptional holidays.',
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
    h3_holidays: 'Exceptional Holidays & Interactive Calendar',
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
    lbl_fairness_mode: 'Repeated consecutive pairs penalty intensity',
    opt_fair_standard: 'Standard — Default (+40 pts per extra consecutive pair)',
    opt_fair_progressive: 'Progressive Repeated-Consecutive Penalty (+100 for 2nd pair, +300 for 3rd+)',
    lbl_senior_search: 'Or search & add Senior/Graduate students (by ID or Name)',
    lbl_special_search: 'Search & add special-circumstance students (by ID or Name)',
    lbl_bulk_paste: '📋 Bulk paste student IDs (optional)',
    lbl_priority_summary: '🎯 Graduating & Special-Needs Priority',
    hint_priority_privacy: 'Internal solver steering only (never shown in printed schedules or student view modals for privacy).',
    lbl_senior_level: 'Prioritize student level/cohort from sheet (e.g. Seniors)',
    opt_none_level: '— None —',
    lbl_senior_ids: 'Or paste Senior/Graduate student IDs (comma or newline separated)',
    lbl_senior_weight: 'Seniority priority weight',
    opt_w_2x: 'Mild (2×) — Balanced for cohort',
    opt_w_3x: 'Moderate (3×) — Clearer preference',
    lbl_special_ids: 'Special-circumstance student IDs (optional)',
    lbl_special_weight: 'Special-circumstance priority level',
    opt_sw_3x: 'Moderate (3×) — Gentle improvement',
    opt_sw_10x: 'High (10×) — Lift out of pressure zone',
    opt_sw_25x: 'Maximum (25×) — Easiest mathematically feasible schedule',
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
    var I18N_EN_TIPS = {
      tip_time_limit: 'Duration the solver searches before auto-stopping (disabled when Unlimited Search is checked).',
      tip_extra_span: 'Extra days added beyond the shortest feasible span to spread exams and reduce consecutives (Auto End Date mode only).',
      tip_max_cap: 'Caps total student sittings per day (or per period in Two-Period mode) to respect hall capacity. Leave blank for no limit.',
      tip_consec3: '"Strict Ban" guarantees 0 students with 3 consecutive exam days. "High Penalty" allows it only if it heavily relieves the rest of the cohort.',
      tip_two_period: 'Allows two exams on the same day in separate periods when needed. A two-period day counts as a Hard exam for prep targets (3 days for Easy+Easy, 4 for all other pairs).',
      tip_tp_cap: 'Sets the highest difficulty pair allowed on the same day, always following the strict preference ladder: Easy+Easy → Easy+Medium → Easy+Hard → Medium+Medium → Medium+Hard → Hard+Hard.',
      tip_tp_policy: 'Emergency (500/750): avoids 2/day unless forced. Balanced (250/400): trades off with cohort relief. Flexible (100/150): looser. Realistic: matches exact visible penalty (+30/+45) with no extra deterrence.',
      tip_special_weight: 'Applied by default to special-needs students; you can also customize an individual weight on each student chip above.',
      tip_max_sol: 'Choose 1 to focus all workers and time on a single best schedule, or 2–4 to generate distinct independent alternatives.',
      tip_workers: 'Auto mode sets parallel workers based on your CPU cores to balance speed and system responsiveness.',
      tip_seed: 'Sets the starting random seed (to preserve an exact schedule 100%, use Compare or Export Excel).'
    };
    document.querySelectorAll('[data-i18n-tip]').forEach(function (el) {
      var tk = el.getAttribute('data-i18n-tip');
      if (!el.hasAttribute('data-ar-tip')) el.setAttribute('data-ar-tip', el.getAttribute('data-tip') || '');
      if (currentLang === 'en' && I18N_EN_TIPS[tk]) el.setAttribute('data-tip', I18N_EN_TIPS[tk]);
      else if (el.hasAttribute('data-ar-tip')) el.setAttribute('data-tip', el.getAttribute('data-ar-tip'));
    });
        document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (dict[k] !== undefined) {
        if (currentLang === 'ar') el.innerHTML = dict[k];
        else el.textContent = dict[k];
      }
    });
    if ($('hdrKicker')) $('hdrKicker').textContent = currentLang === 'en' ? 'EXAM TIMETABLING PLATFORM' : 'منصة جدولة الامتحانات الجامعية';
    if ($('hdrTitle')) $('hdrTitle').textContent = currentLang === 'en' ? 'Smart Scheduler' : 'المُجدول';
    document.title = currentLang === 'en' ? 'Smart Scheduler · 3.6.8' : 'المُجدول | Smart Scheduler · 3.6.8';
    if ($('langToggleBtn')) $('langToggleBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('hdrSubtitle')) $('hdrSubtitle').textContent = currentLang === 'en' ? 'Smart University Exam Timetabling & Evaluation Platform' : 'منصة ذكية لتحليل وتقييم وإنشاء جداول الامتحانات الجامعية';
    if ($('hdrCredit')) $('hdrCredit').textContent = currentLang === 'en' ? 'Developed by: Eng. Abdelhady Ibrahim Mahrous' : 'إعداد وتطوير: م. عبدالهادي إبراهيم محروس';
    if ($('footerCredit')) $('footerCredit').innerHTML = currentLang === 'en' ? 'Developed by: <b>Eng. Abdelhady Ibrahim Mahrous</b> · Smart Scheduler (v3.6.8)' : 'إعداد وتطوير: <b>م. عبدالهادي إبراهيم محروس</b> · المُجدول (الإصدار 3.6.8)';
    if ($('startTutorialBtn')) $('startTutorialBtn').textContent = currentLang === 'en' ? '❓ Tutorial' : '❓ دليل الاستخدام';
    if ($('aboutBtn')) { $('aboutBtn').textContent = currentLang === 'en' ? 'ℹ️ About' : 'ℹ️ عن المشروع'; $('aboutBtn').title = tr('عن المنصة والمطوّر', 'About the platform & developer'); }
    if ($('closeAboutModal')) $('closeAboutModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('closePortalShareModal')) $('closePortalShareModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('closeInfoListModal')) $('closeInfoListModal').textContent = tr('إغلاق ×', 'Close ×');
    if (window.AboutModal && typeof window.AboutModal.render === 'function') window.AboutModal.render();
    populateSeniorLevelDropdown();
    if ($('status')) $('status').textContent = tr('يعمل في المتصفح · 3.6.8', 'Browser Engine · 3.6.8');
    if ($('scheduleLabel')) $('scheduleLabel').placeholder = tr('مثال: الجدول المقترح أ', 'e.g., Proposed Schedule A');
    if ($('ovReason')) $('ovReason').placeholder = tr('اختياري — مثال: طلب رئيس القسم', 'Optional — e.g., Department request');
    if ($('maxStudentsPerDay')) $('maxStudentsPerDay').placeholder = tr('بدون حد — مثال: 220', 'No limit — e.g., 220');
    if ($('solverSeed')) $('solverSeed').placeholder = tr('عشوائي تلقائي', 'Auto random');
    if ($('parallelWorkers') && $('parallelWorkers').options && $('parallelWorkers').options[0]) {
      var hw = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : 2;
      var autoW = Math.max(1, Math.min(4, Math.floor(hw / 2) || 1));
      $('parallelWorkers').options[0].textContent = tr(
        'تلقائي حسب الجهاز — ' + autoW + ' عمال (موصى به)',
        'Auto by device — ' + autoW + ' worker(s) (Recommended)'
      );
    }
    if ($('seniorSearchInput')) $('seniorSearchInput').placeholder = tr('اكتب جزءًا من كود الطالب أو اسمه...', 'Type part of student ID or name...');
    if ($('specialSearchInput')) $('specialSearchInput').placeholder = tr('اكتب جزءًا من كود الطالب أو اسمه...', 'Type part of student ID or name...');
    renderPriorityChips('senior');
    renderPriorityChips('special');
    syncPriorityMaskBtnUI();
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
    if ($('closeStudentManagerModal')) $('closeStudentManagerModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('closeDamageManualModal')) $('closeDamageManualModal').textContent = tr('إغلاق ×', 'Close ×');
    if ($('closeTutHubModal')) $('closeTutHubModal').textContent = tr('إغلاق ×', 'Close ×');
    renderConstraintPickers();
    renderOverridesList();
    renderTitaniumList();
    renderDateConstraintsList();
    if (state.courses && state.courses.length) renderCourses();
    if (typeof renderImportSummary === 'function' && state.registrations) renderImportSummary();
    if (typeof updateGenAccordionBadges === 'function') updateGenAccordionBadges();
    if (typeof refreshVisualCalendarNow === 'function') refreshVisualCalendarNow();
    if (window.InteractiveTutorial && typeof window.InteractiveTutorial.refresh === 'function') window.InteractiveTutorial.refresh();
    updateRuleCountBadges();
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
    fairnessMode: 'standard',
    twoPeriodMode: false,
    twoPeriodCap: 'strict_ee',
    twoPeriodPenaltyMode: 'emergency',
    extraSpanDays: 3,
    parallelWorkers: '',
    calMode: 'fixed',
    blockedWeekdays: [4],
    theme: 'light',
    lang: 'ar',
    uiMode: 'simple'
  };

  function collectAppPrefs() {
    return {
      version: '3.6.8',
      timeLimit: Number($('timeLimit') ? $('timeLimit').value : 60) || 60,
      unlimitedTime: !!($('unlimitedTime') && $('unlimitedTime').checked),
      autoStopPlateau: !!($('autoStopPlateau') && $('autoStopPlateau').checked),
      plateauSeconds: Number($('plateauSeconds') ? $('plateauSeconds').value : 35) || 35,
      maxSolutions: Number($('maxSolutions') ? $('maxSolutions').value : 1) || 1,
      consec3Mode: $('consec3Mode') ? $('consec3Mode').value : 'hard',
      maxStudentsPerDay: ($('maxStudentsPerDay') && $('maxStudentsPerDay').value.trim()) ? Number($('maxStudentsPerDay').value) : '',
      fairnessMulti: $('fairnessMulti') ? $('fairnessMulti').checked : true,
      fairnessMode: ($('fairnessMode') && $('fairnessMode').value === 'progressive') ? 'progressive' : 'standard',
      twoPeriodMode: !!($('twoPeriodMode') && $('twoPeriodMode').checked),
      twoPeriodCap: getTwoPeriodCap(),
      twoPeriodPenaltyMode: $('twoPeriodPenaltyMode') ? $('twoPeriodPenaltyMode').value : 'emergency',
      extraSpanDays: Number($('extraSpanDays') ? $('extraSpanDays').value : 3),
      parallelWorkers: ($('parallelWorkers') && $('parallelWorkers').value.trim()) ? Number($('parallelWorkers').value) : '',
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
    if (p.fairnessMulti !== undefined && $('fairnessMulti')) { $('fairnessMulti').checked = !!p.fairnessMulti; syncFairnessModeUI(); }
    if (p.fairnessMode && $('fairnessMode') && ['standard', 'progressive'].indexOf(p.fairnessMode) >= 0) $('fairnessMode').value = p.fairnessMode;
    if (p.twoPeriodMode !== undefined && $('twoPeriodMode')) { $('twoPeriodMode').checked = !!p.twoPeriodMode; syncTwoPeriodUI(); }
    if ($('twoPeriodCap')) { if (p.twoPeriodCap && ['strict_ee', 'strict_em', 'flexible', 'open'].indexOf(p.twoPeriodCap) >= 0) $('twoPeriodCap').value = p.twoPeriodCap; else if (p.allowEasyMediumSameDay !== undefined) $('twoPeriodCap').value = p.allowEasyMediumSameDay ? 'strict_em' : 'strict_ee'; }
    if (p.twoPeriodPenaltyMode && $('twoPeriodPenaltyMode') && ['emergency', 'balanced', 'flexible', 'realistic'].indexOf(p.twoPeriodPenaltyMode) >= 0) $('twoPeriodPenaltyMode').value = p.twoPeriodPenaltyMode;
    syncTwoPeriodUI();
    if (p.extraSpanDays !== undefined && $('extraSpanDays')) $('extraSpanDays').value = String(Math.max(0, Math.min(30, Number(p.extraSpanDays))));
    if (p.parallelWorkers !== undefined && $('parallelWorkers')) { var pwN = (p.parallelWorkers === '' || p.parallelWorkers === null) ? '' : String(Math.max(1, Math.min(4, Number(p.parallelWorkers) || 1))); $('parallelWorkers').value = pwN; }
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
    if (state.isDemoMode || !state.registrations || !Object.keys(state.registrations).length) return;
    try {
      var payload = {
        version: '3.6.8',
        savedAt: Date.now(),
        activeTab: state.activeTab || 'data',
        registrations: state.registrations,
        studentNames: state.studentNames || {},
        studentLevels: state.studentLevels || {},
        originalImportSnapshot: state.originalImportSnapshot || null,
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
    state.originalImportSnapshot = null;
    state.isDemoMode = false;
    state.studentNames = {};
    state.studentLevels = {};
    state.selectedSeniorIds = [];
    state.selectedSpecialIds = [];
    state.specialStudentWeights = {};
    state.seniorStudentWeights = {};
    state.seniorLevelWeights = {};
    state.excludedLevelStudents = {};
    renderPriorityChips('senior');
    renderPriorityChips('special');
    populateSeniorLevelDropdown();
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
    if (typeof syncDataPresenceUI === 'function') syncDataPresenceUI();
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
      state.studentLevels = (s.studentLevels && typeof s.studentLevels === 'object') ? s.studentLevels : {};
      state.originalImportSnapshot = (s.originalImportSnapshot && s.originalImportSnapshot.registrations) ? s.originalImportSnapshot : { registrations: JSON.parse(JSON.stringify(state.registrations || {})), studentNames: Object.assign({}, state.studentNames || {}), studentLevels: Object.assign({}, state.studentLevels || {}), courses: (Array.isArray(s.courses) ? s.courses.slice() : []) };
      populateSeniorLevelDropdown();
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
      if (typeof syncDataPresenceUI === 'function') syncDataPresenceUI();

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
      state.importBannerState = { kind: 'restored' };
      renderImportSummary();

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
  syncDataPresenceUI();
  refreshVisualCalendarNow();

})();
