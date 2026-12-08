// Smart Scheduler (المُجدول) — Student Exam Portal (v3.6.8: Mobile-First + Personal & Highlighted Full Schedule + Jump-to-Course Dropdown + Smart 10s Fade Dhikr)
(function (global) {
  'use strict';
  var LANG_KEY = 'scheduler3000_lang_v1', THEME_KEY = 'scheduler3000_theme_v1', LAST_ID_KEY = 'smart_scheduler_portal_last_sid_v1', DHIKR_PREF_KEY = 'scheduler3000_dhikr_prefs_v1', PORTAL_DHIKR_KEY = 'smart_scheduler_portal_dhikr_ui_v1';
  var currentLang = ((localStorage.getItem(LANG_KEY) || localStorage.getItem('smart_scheduler_lang')) === 'en') ? 'en' : 'ar';
  var portalData = null, lastStatusState = null;
  var activeSid = '', activeView = 'personal', fullSearchQuery = '', highlightedCourseIdx = -1, fullOnlyMine = false;
  var ADHKAR_LIST = ['اللهم صلِّ وسلم وبارك على نبينا محمد ﷺ', 'سبحان الله وبحمده، سبحان الله العظيم', 'ربِّ اشرح لي صدري ويسّر لي أمري', 'أستغفر الله العظيم وأتوب إليه', 'اللهم لا سهل إلا ما جعلته سهلًا', 'لا حول ولا قوة إلا بالله العلي العظيم', 'الحمد لله حمدًا كثيرًا طيبًا مباركًا فيه', 'لا إله إلا الله وحده لا شريك له'];
  var dhikrIdx = 0, dhikrPaused = false, dhikrAutoTimer = null, dhikrPrefs = { count: 0 }, portalDhikrUI = { hidden: false, vibrate: true };
  try { var savedD = JSON.parse(localStorage.getItem(DHIKR_PREF_KEY) || 'null'); if (savedD && typeof savedD === 'object') { dhikrPrefs = Object.assign({ count: 0 }, savedD); dhikrPrefs.count = Number(savedD.count) || 0; } } catch (_) {}
  try { var savedP = JSON.parse(localStorage.getItem(PORTAL_DHIKR_KEY) || 'null'); if (savedP && typeof savedP === 'object') { portalDhikrUI.hidden = !!savedP.hidden; portalDhikrUI.vibrate = savedP.vibrate !== false; } } catch (_) {}
  function saveDhikrPrefs() { try { localStorage.setItem(DHIKR_PREF_KEY, JSON.stringify(dhikrPrefs)); } catch (_) {} }
  function savePortalDhikrUI() { try { localStorage.setItem(PORTAL_DHIKR_KEY, JSON.stringify(portalDhikrUI)); } catch (_) {} }
  function $(id) { return document.getElementById(id); }
  function tr(ar, en) { return currentLang === 'en' ? en : ar; }
  function esc(str) { return String(str || '').replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function normalizeWorkerUrl(rawUrl) { var u = String(rawUrl || '').trim(); if (!u) return ''; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; return u.replace(/\/+$/, ''); }
  function sanitizeShortId(rawId) { return String(rawId || '').trim().replace(/[^a-zA-Z0-9_-].*$/, ''); }
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function base64UrlToBytes(b64u) { var b64 = b64u.replace(/-/g, '+').replace(/_/g, '/'); while (b64.length % 4) b64 += '='; var bin = atob(b64), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  async function decodeHashPayload(hashStr) {
    if (!hashStr) return null;
    if (hashStr.indexOf('#z=') === 0) {
      var raw = base64UrlToBytes(hashStr.slice(3));
      if (typeof DecompressionStream === 'undefined') throw new Error(tr('متصفحك قديم ولا يدعم فك ضغط الرابط. يُرجى استخدام متصفح حديث.', 'Your browser is too old to decode compressed links.'));
      var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(raw); w.close();
      return JSON.parse(await new Response(ds.readable).text());
    }
    if (hashStr.indexOf('#j=') === 0) return JSON.parse(new TextDecoder().decode(base64UrlToBytes(hashStr.slice(3))));
    return null;
  }
  function isoToOrd(iso) { var p = String(iso || '').split('-'); return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000); }
  function dayName(iso) { var p = String(iso || '').split('-'), d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).getUTCDay(); return currentLang === 'en' ? ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d] : ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d]; }
  function effectiveGap(ordA, ordB, nonStudyOrds) { if (ordB <= ordA) return 0; var raw = (ordB - ordA) - 1; if (!nonStudyOrds || !nonStudyOrds.length || raw <= 0) return Math.max(0, raw); var ex = 0; for (var i = 0; i < nonStudyOrds.length; i++) if (nonStudyOrds[i] > ordA && nonStudyOrds[i] < ordB) ex++; return Math.max(0, raw - ex); }
  function rotateDhikrSmooth() { var txtEl = $('spDhikrText'); if (!txtEl) return; txtEl.classList.add('fading'); setTimeout(function () { dhikrIdx = (dhikrIdx + 1) % ADHKAR_LIST.length; txtEl.textContent = '✨ ' + ADHKAR_LIST[dhikrIdx]; txtEl.classList.remove('fading'); }, 320); }
  function startDhikrAutoRotate() { if (dhikrAutoTimer) clearInterval(dhikrAutoTimer); dhikrAutoTimer = setInterval(function () { if (dhikrPaused || portalDhikrUI.hidden || document.hidden) return; rotateDhikrSmooth(); }, 10000); }
  function syncDhikrUI() {
    if ($('spDhikrCard')) $('spDhikrCard').classList.toggle('hidden', !!portalDhikrUI.hidden);
    if ($('spShowDhikrBtn')) { $('spShowDhikrBtn').classList.toggle('hidden', !portalDhikrUI.hidden); $('spShowDhikrBtn').textContent = tr('✨ إظهار الأذكار', '✨ Show Dhikr'); }
    if ($('spDhikrText')) $('spDhikrText').textContent = '✨ ' + ADHKAR_LIST[dhikrIdx % ADHKAR_LIST.length];
    if ($('spDhikrNextBtn')) $('spDhikrNextBtn').textContent = tr('🔄 ذكر آخر', '🔄 Next');
    if ($('spDhikrCountBtn')) $('spDhikrCountBtn').innerHTML = tr('📿 سبّحت', '📿 Count') + ' (<span id="spDhikrCount">' + dhikrPrefs.count + '</span>)';
    if ($('spDhikrVibBtn')) { $('spDhikrVibBtn').classList.toggle('muted-vib', !portalDhikrUI.vibrate); $('spDhikrVibBtn').textContent = portalDhikrUI.vibrate ? '📳' : '🔕'; $('spDhikrVibBtn').title = portalDhikrUI.vibrate ? tr('الاهتزاز مفعّل عند التسبيح (اضغط للكتم)', 'Vibration ON') : tr('الاهتزاز مكتوم (اضغط للتشغيل)', 'Vibration muted'); }
    if ($('spDhikrHideBtn')) $('spDhikrHideBtn').title = tr('إخفاء شريط الأذكار', 'Hide Dhikr bar');
  }
  function setStatusBanner(stateObj) {
    lastStatusState = stateObj; var statusEl = $('spLoadStatus'); if (!statusEl) return;
    if (!stateObj) { statusEl.className = 'hidden'; statusEl.innerHTML = ''; return; }
    statusEl.className = stateObj.cls;
    if (stateObj.retry) { statusEl.innerHTML = '<div class="sp-msg-row"><span>' + esc(tr(stateObj.ar, stateObj.en)) + '</span><button type="button" id="spRetryBtn" class="sp-btn-sec">' + esc(tr('🔄 إعادة المحاولة', '🔄 Retry')) + '</button></div>'; if ($('spRetryBtn')) $('spRetryBtn').onclick = function () { loadPortalData(); }; }
    else statusEl.textContent = tr(stateObj.ar, stateObj.en);
  }
  function applyLangUI() {
    document.documentElement.lang = currentLang; document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';
    if ($('spTitle')) $('spTitle').textContent = tr('بوابة جدول الامتحانات للطلاب', 'Student Exam Timetable Portal');
    if ($('spSubtitle')) $('spSubtitle').textContent = (portalData && portalData.t) ? portalData.t : tr('منصة المُجدول — عرض جدولك الشخصي والجدول العام وأيام المذاكرة', 'Smart Scheduler — Personal & Full Exam Timetable');
    if ($('spLangBtn')) $('spLangBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('spThemeBtn')) $('spThemeBtn').textContent = document.body.classList.contains('dark') ? tr('☀️ فاتح', '☀️ Light') : tr('🌙 ليلي', '🌙 Dark');
    if ($('spCodeLabel')) $('spCodeLabel').textContent = tr('أدخل كود الطالب', 'Enter Your Student ID');
    if ($('spCodeInput')) $('spCodeInput').placeholder = tr('مثال: 20240015', 'e.g., 20240015');
    if ($('spSearchBtn')) $('spSearchBtn').textContent = tr('🔍 عرض جدولي', '🔍 View My Schedule');
    if ($('spPrivacyNote')) $('spPrivacyNote').textContent = tr('🔒 للخصوصية: يتم البحث بكود الطالب فقط دون عرض أسماء أو بيانات طلاب آخرين.', '🔒 Privacy: Search is by Student ID only.');
    if ($('spBrowseFullBtn')) {
      $('spBrowseFullBtn').textContent = tr('📅 استعراض الجدول العام الكامل', '📅 Browse Full Schedule');
      $('spBrowseFullBtn').classList.toggle('hidden', !(portalData && Array.isArray(portalData.c) && portalData.c.length));
    }
    if ($('spFooterBrand')) $('spFooterBrand').textContent = tr('منصة المُجدول', 'Smart Scheduler');
    if ($('aboutBtn')) $('aboutBtn').textContent = tr('ℹ️ عن المشروع', 'ℹ️ About');
    if ($('closeAboutModal')) $('closeAboutModal').textContent = tr('إغلاق ×', 'Close ×');
    if (global.AboutModal && typeof global.AboutModal.render === 'function') global.AboutModal.render();
    syncDhikrUI(); if (lastStatusState) setStatusBanner(lastStatusState);
  }
  function copyTextWithFeedback(txt, toastId, doneMsg, failMsg) {
    function showCopyStatus(ok) {
      var el = $(toastId); if (!el) return;
      el.textContent = ok ? doneMsg : failMsg;
      el.style.color = ok ? 'var(--green)' : 'var(--amber)';
      el.classList.remove('hidden');
    }
    function fallbackCopy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showCopyStatus(!!ok);
      } catch (_) { showCopyStatus(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { showCopyStatus(true); }).catch(fallbackCopy);
    else fallbackCopy();
  }
  function resolveStudentId(sidRaw) {
    var sid = String(sidRaw || '').trim();
    if (!sid || !portalData || !portalData.e) return { sid: sid, idxs: null };
    var idxs = portalData.e[sid];
    if (!idxs) {
      var low = sid.toLowerCase(), keys = Object.keys(portalData.e);
      for (var k = 0; k < keys.length; k++) {
        if (keys[k].toLowerCase() === low) { sid = keys[k]; idxs = portalData.e[sid]; break; }
      }
    }
    return { sid: sid, idxs: (idxs && idxs.length) ? idxs : null };
  }
  function buildAllScheduleData(mySet) {
    var courses = (portalData && portalData.c) || [], slots = (portalData && portalData.s) || [];
    var hasAnyPeriod = slots.some(function (s) { return String(s || '').indexOf('|2') >= 0; });
    var byDate = {}, flatItems = [];
    for (var i = 0; i < courses.length; i++) {
      var rawSlot = String(slots[i] || '').trim();
      if (!rawSlot) continue;
      var parts = rawSlot.split('|'), iso = parts[0], per = parts.length > 1 ? Number(parts[1]) : 1;
      if (!iso) continue;
      var ord = isoToOrd(iso);
      if (!byDate[iso]) byDate[iso] = { date: iso, ord: ord, items: [], hasMine: false };
      var isMine = !!(mySet && mySet[i]);
      if (isMine) byDate[iso].hasMine = true;
      var rec = { idx: i, course: courses[i], date: iso, ord: ord, period: per, isMine: isMine };
      byDate[iso].items.push(rec);
      flatItems.push(rec);
    }
    var days = Object.keys(byDate).map(function (k) { return byDate[k]; }).sort(function (a, b) { return a.ord - b.ord; });
    days.forEach(function (d) {
      d.items.sort(function (a, b) {
        if (a.period !== b.period) return a.period - b.period;
        if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
        return String(a.course).localeCompare(String(b.course));
      });
    });
    flatItems.sort(function (a, b) {
      return (a.ord - b.ord) || (a.period - b.period) || String(a.course).localeCompare(String(b.course));
    });
    return { days: days, flatItems: flatItems, totalCourses: flatItems.length, hasAnyPeriod: hasAnyPeriod };
  }
  function buildFullDaysListHtml(allData, onlyMineFlag, hitIdx) {
    var html = '', visibleCourses = 0;
    allData.days.forEach(function (d) {
      var matched = onlyMineFlag ? d.items.filter(function (it) { return it.isMine; }) : d.items;
      if (!matched.length) return;
      visibleCourses += matched.length;
      var dayHasMine = matched.some(function (it) { return it.isMine; });
      var rowsHtml = matched.map(function (it) {
        var isHit = (hitIdx === it.idx);
        var perBadge = allData.hasAnyPeriod ? ('<span class="sp-badge ' + (it.period === 2 ? 'sp-b-amber' : 'sp-b-blue') + '">' + esc(it.period === 2 ? tr('فترة 2', 'Period 2') : tr('فترة 1', 'Period 1')) + '</span>') : '';
        var mineBadge = it.isMine ? ('<span class="sp-badge sp-b-mine">' + esc(tr('✓ مادتك', '✓ Yours')) + '</span>') : '';
        var hitBadge = isHit ? ('<span class="sp-badge sp-b-found">' + esc(tr('🔍 المادة المختارة', '🔍 Selected')) + '</span>') : '';
        var cls = 'sp-day-course' + (it.isMine ? ' is-mine' : '') + (isHit ? ' is-search-hit' : '');
        return '<div class="' + cls + '" data-sp-course-idx="' + it.idx + '"><div class="sp-day-course-name">' + esc(it.course) + '</div><div class="sp-day-course-badges">' + hitBadge + perBadge + mineBadge + '</div></div>';
      }).join('');
      html += '<div class="sp-day-group' + (dayHasMine ? ' has-mine' : '') + '"><div class="sp-day-head"><span>📅 ' + esc(dayName(d.date)) + ' <span class="sp-date-sub">' + esc(d.date) + '</span></span><span class="sp-badge ' + (dayHasMine ? 'sp-b-green' : 'sp-b-blue') + '">' + matched.length + ' ' + esc(tr(matched.length === 1 ? 'مادة' : 'مواد', matched.length === 1 ? 'exam' : 'exams')) + '</span></div><div class="sp-day-courses">' + rowsHtml + '</div></div>';
    });
    if (!visibleCourses) {
      return '<div class="sp-msg sp-warn" style="margin:0;">' + esc(tr('لا توجد مواد لعرضها في هذا الفلتر.', 'No courses to display for this filter.')) + '</div>';
    }
    return html;
  }
  function renderViewTabsHtml(myCount, totalCount) {
    if (!activeSid) return '';
    return '<div class="sp-view-tabs no-print" role="tablist">' +
      '<button type="button" id="spTabPersonal" class="sp-view-tab' + (activeView === 'personal' ? ' active' : '') + '" role="tab" aria-selected="' + (activeView === 'personal' ? 'true' : 'false') + '">🎯 ' + esc(tr('جدولي الشخصي', 'My Schedule')) + ' <span class="sp-tab-cnt">' + myCount + '</span></button>' +
      '<button type="button" id="spTabFull" class="sp-view-tab' + (activeView === 'full' ? ' active' : '') + '" role="tab" aria-selected="' + (activeView === 'full' ? 'true' : 'false') + '">📅 ' + esc(tr('الجدول العام الكامل', 'Full Schedule')) + ' <span class="sp-tab-cnt">' + totalCount + '</span></button>' +
    '</div>';
  }
  function bindViewTabEvents() {
    if ($('spTabPersonal')) $('spTabPersonal').onclick = function () { if (activeView !== 'personal') { activeView = 'personal'; renderCurrentView(); } };
    if ($('spTabFull')) $('spTabFull').onclick = function () { if (activeView !== 'full') { activeView = 'full'; renderCurrentView(); } };
  }
  function scrollToHighlightedCourse(idx) {
    if (idx < 0) return;
    var el = document.querySelector('[data-sp-course-idx="' + idx + '"]');
    if (!el) return;
    el.classList.remove('is-search-pulse');
    void el.offsetWidth;
    el.classList.add('is-search-pulse');
    try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) { el.scrollIntoView(); }
  }
  var docDropdownCloseHandler = null;
  function renderFullScheduleCard(mySet, myCount) {
    var out = $('spResult'); if (!out || !portalData) return;
    var allData = buildAllScheduleData(mySet);
    var arrow = currentLang === 'en' ? ' → ' : ' ← ';
    var rangeStr = allData.days.length ? (allData.days[0].date + arrow + allData.days[allData.days.length - 1].date) : '';
    var copyLines = [tr('📅 الجدول العام الكامل للامتحانات: ', '📅 Full Exam Schedule: ') + (portalData.t || '')];
    allData.days.forEach(function (d) {
      copyLines.push('\n— ' + dayName(d.date) + ' (' + d.date + '):');
      d.items.forEach(function (it) {
        var perTxt = allData.hasAnyPeriod ? (' [' + (it.period === 2 ? tr('فترة 2', 'P2') : tr('فترة 1', 'P1')) + ']') : '';
        copyLines.push((it.isMine ? '★ ' : '• ') + it.course + perTxt + (it.isMine ? (' (' + tr('مادتك', 'Yours') + ')') : ''));
      });
    });
    var mineChipHtml = activeSid ? ('<span class="sp-meta-chip accent">✓ ' + myCount + ' ' + esc(tr('موادك ملوّنة بالجدول', 'yours highlighted')) + '</span>') : '';
    var mineToggleHtml = activeSid ? ('<button type="button" id="spFullMineToggle" class="sp-filter-pill' + (fullOnlyMine ? ' active' : '') + '">' + esc(fullOnlyMine ? tr('✓ إظهار موادي فقط (مفعّل)', '✓ My courses only (ON)') : tr('🎯 إظهار موادي فقط', '🎯 Highlighted only')) + '</button>') : '';
    var legendHtml = activeSid
      ? ('<div class="sp-full-legend no-print"><span class="sp-legend-dot"></span><span>' + esc(tr('المواد المميّزة باللون الأخضر هي موادك المسجّلة للكود «' + activeSid + '». ابحث واختر أي مادة للقفز إليها وتظليلها وسط الجدول الكامل.', 'Highlighted courses belong to your ID "' + activeSid + '". Pick any course below to jump to and highlight it in context.')) + '</span></div>')
      : ('<div class="sp-full-legend no-print"><span>💡 ' + esc(tr('أدخل كودك بالأعلى لتمييز موادك تلقائيًا، أو اختر أي مادة من القائمة أدناه للانتقال إليها وتظليلها داخل الجدول.', 'Enter your Student ID above to highlight your courses, or pick any course below to jump to it.')) + '</span></div>');
    var showClear = !!(fullSearchQuery || highlightedCourseIdx >= 0);
    out.innerHTML = renderViewTabsHtml(myCount, allData.totalCourses) +
      '<div class="sp-card">' +
        '<div class="sp-card-head">' +
          '<div><h2 style="margin:0 0 4px;font-size:18.5px;">📅 ' + esc(tr('الجدول العام الكامل', 'Full Department Schedule')) + '</h2>' +
          '<div class="sp-sub-meta"><span class="sp-meta-chip">📚 ' + allData.totalCourses + ' ' + esc(tr('مادة', 'courses')) + '</span><span class="sp-meta-chip">🗓️ ' + allData.days.length + ' ' + esc(tr('أيام امتحانات', 'exam days')) + '</span>' + (rangeStr ? '<span class="sp-meta-chip">' + esc(rangeStr) + '</span>' : '') + mineChipHtml + '</div></div>' +
          '<div class="sp-card-actions no-print"><button type="button" id="spCopyFullBtn" class="sp-btn-sec sp-btn-outline">' + esc(tr('📋 نسخ الجدول العام', '📋 Copy Full')) + '</button><button type="button" id="spPrintBtn" class="sp-btn-sec">' + esc(tr('🖨️ طباعة / PDF', '🖨️ Print / PDF')) + '</button></div>' +
        '</div>' +
        '<div id="spCopyToast" class="sp-copy-toast hidden"></div>' +
        legendHtml +
        '<div class="sp-full-tools no-print">' +
          '<div class="sp-full-search-wrap" id="spFullSearchWrap">' +
            '<div class="sp-full-input-row">' +
              '<input type="text" id="spFullSearchInput" class="sp-full-search" autocomplete="off" value="' + esc(fullSearchQuery) + '" placeholder="' + esc(tr('🔍 ابحث واختر مادة للانتقال إليها وتظليلها...', '🔍 Search & pick a course to highlight...')) + '">' +
              '<button type="button" id="spFullClearBtn" class="sp-full-clear' + (showClear ? '' : ' hidden') + '" title="' + esc(tr('مسح التظليل', 'Clear highlight')) + '">×</button>' +
            '</div>' +
            '<div id="spFullSearchDd" class="sp-full-dd hidden" role="listbox"></div>' +
          '</div>' +
          mineToggleHtml +
        '</div>' +
        '<div id="spFullDaysList" class="sp-days-grid">' + buildFullDaysListHtml(allData, activeSid ? fullOnlyMine : false, highlightedCourseIdx) + '</div>' +
      '</div>';
    bindViewTabEvents();
    if ($('spPrintBtn')) $('spPrintBtn').onclick = function () { window.print(); };
    if ($('spCopyFullBtn')) $('spCopyFullBtn').onclick = function () {
      copyTextWithFeedback(copyLines.join('\n'), 'spCopyToast', tr('✓ تم نسخ الجدول العام بنجاح.', '✓ Full schedule copied!'), tr('⚠️ تعذر النسخ التلقائي؛ استخدم «طباعة / PDF».', '⚠️ Automatic copy unavailable; use Print/PDF.'));
    };
    var searchInp = $('spFullSearchInput'), ddEl = $('spFullSearchDd'), clearBtn = $('spFullClearBtn'), wrapEl = $('spFullSearchWrap');
    function syncClearBtn() {
      if (clearBtn) clearBtn.classList.toggle('hidden', !(fullSearchQuery || highlightedCourseIdx >= 0));
    }
    function closeDropdown() {
      if (ddEl) ddEl.classList.add('hidden');
    }
    function pickCourseAndJump(item) {
      if (!item) return;
      highlightedCourseIdx = item.idx;
      fullSearchQuery = item.course;
      if (searchInp) searchInp.value = item.course;
      closeDropdown();
      syncClearBtn();
      if (activeSid && fullOnlyMine && !item.isMine) {
        fullOnlyMine = false;
        renderFullScheduleCard(mySet, myCount);
        setTimeout(function () { scrollToHighlightedCourse(item.idx); }, 30);
        return;
      }
      var listBox = $('spFullDaysList');
      if (listBox) listBox.innerHTML = buildFullDaysListHtml(allData, activeSid ? fullOnlyMine : false, highlightedCourseIdx);
      setTimeout(function () { scrollToHighlightedCourse(item.idx); }, 25);
    }
    function renderDropdownOptions(query) {
      if (!ddEl) return;
      var q = String(query || '').trim().toLowerCase();
      var matches = allData.flatItems.filter(function (it) {
        if (!q) return true;
        return String(it.course || '').toLowerCase().indexOf(q) >= 0 ||
               String(it.date).indexOf(q) >= 0 ||
               dayName(it.date).toLowerCase().indexOf(q) >= 0;
      });
      if (!matches.length) {
        ddEl.innerHTML = '<div class="sp-full-dd-empty">' + esc(tr('لا توجد مادة مطابقة في الجدول.', 'No matching course found.')) + '</div>';
      } else {
        ddEl.innerHTML = matches.map(function (it) {
          var mineTag = it.isMine ? ('<span class="sp-badge sp-b-mine" style="font-size:11px;padding:1px 6px;">✓</span>') : '';
          var perTxt = allData.hasAnyPeriod ? (' · ' + (it.period === 2 ? tr('ف2', 'P2') : tr('ف1', 'P1'))) : '';
          var selCls = (it.idx === highlightedCourseIdx) ? ' is-selected' : '';
          return '<button type="button" class="sp-full-dd-item' + selCls + '" data-dd-idx="' + it.idx + '"><span class="sp-full-dd-name">' + esc(it.course) + '</span><span class="sp-full-dd-meta">' + mineTag + '<span>' + esc(dayName(it.date) + ' ' + it.date.slice(5) + perTxt) + '</span></span></button>';
        }).join('');
        ddEl.querySelectorAll('[data-dd-idx]').forEach(function (btn) {
          btn.onclick = function (ev) {
            ev.stopPropagation();
            var idxNum = Number(btn.getAttribute('data-dd-idx'));
            var found = allData.flatItems.find(function (x) { return x.idx === idxNum; });
            if (found) pickCourseAndJump(found);
          };
        });
      }
      ddEl.classList.remove('hidden');
    }
    if (searchInp) {
      searchInp.onfocus = function () { renderDropdownOptions(searchInp.value); };
      searchInp.onclick = function (ev) { ev.stopPropagation(); renderDropdownOptions(searchInp.value); };
      searchInp.oninput = function () {
        fullSearchQuery = searchInp.value || '';
        if (!fullSearchQuery.trim() && highlightedCourseIdx >= 0) {
          highlightedCourseIdx = -1;
          var listBox = $('spFullDaysList');
          if (listBox) listBox.innerHTML = buildFullDaysListHtml(allData, activeSid ? fullOnlyMine : false, -1);
        }
        syncClearBtn();
        renderDropdownOptions(fullSearchQuery);
      };
      searchInp.onkeydown = function (ev) {
        if (ev.key === 'Escape') { closeDropdown(); searchInp.blur(); }
        else if (ev.key === 'Enter') {
          ev.preventDefault();
          var firstBtn = ddEl && ddEl.querySelector('[data-dd-idx]');
          if (firstBtn) firstBtn.click();
        }
      };
    }
    if (clearBtn) {
      clearBtn.onclick = function (ev) {
        ev.stopPropagation();
        fullSearchQuery = '';
        highlightedCourseIdx = -1;
        if (searchInp) searchInp.value = '';
        closeDropdown();
        syncClearBtn();
        var listBox = $('spFullDaysList');
        if (listBox) listBox.innerHTML = buildFullDaysListHtml(allData, activeSid ? fullOnlyMine : false, -1);
      };
    }
    if (docDropdownCloseHandler) document.removeEventListener('click', docDropdownCloseHandler);
    docDropdownCloseHandler = function (ev) {
      if (wrapEl && ev.target && !wrapEl.contains(ev.target)) closeDropdown();
    };
    document.addEventListener('click', docDropdownCloseHandler);
    if ($('spFullMineToggle')) $('spFullMineToggle').onclick = function () {
      fullOnlyMine = !fullOnlyMine;
      renderFullScheduleCard(mySet, myCount);
    };
  }
  function renderCurrentView() {
    var out = $('spResult'); if (!out) return;
    if (!portalData || !portalData.e) { out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم تحميل بيانات الجدول من الرابط.', 'Schedule data is not loaded.')) + '</div>'; return; }
    if (!activeSid) {
      if (activeView === 'full') renderFullScheduleCard(null, 0);
      return;
    }
    var resolved = resolveStudentId(activeSid);
    if (!resolved.idxs) {
      out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم العثور على جدول للكود «' + activeSid + '». تأكد من كتابة الكود بشكل صحيح.', 'No schedule found for "' + activeSid + '".')) + '</div>';
      return;
    }
    var sid = resolved.sid, idxs = resolved.idxs, mySet = {};
    idxs.forEach(function (ci) { mySet[ci] = true; });
    if (activeView === 'full') {
      renderFullScheduleCard(mySet, idxs.length);
      return;
    }
    var nonStudyOrds = (portalData.n || []).map(isoToOrd);
    var items = idxs.map(function (ci) { var rawSlot = String(portalData.s[ci] || ''), parts = rawSlot.split('|'); return { course: portalData.c[ci], date: parts[0], period: parts.length > 1 ? Number(parts[1]) : 1, ord: isoToOrd(parts[0]) }; }).sort(function (a, b) { return (a.ord - b.ord) || (a.period - b.period) || a.course.localeCompare(b.course); });
    var cohortHasP2 = (portalData.s || []).some(function (s) { return String(s || '').indexOf('|2') >= 0; }), hasAnyPeriod = cohortHasP2 || items.some(function (x) { return x.period === 2; });
    var dateCounts = {}; items.forEach(function (x) { dateCounts[x.date] = (dateCounts[x.date] || 0) + 1; });
    var uniqOrds = Array.from(new Set(items.map(function (x) { return x.ord; }))).sort(function (a, b) { return a - b; }), prevOrdMap = {};
    for (var u = 1; u < uniqOrds.length; u++) prevOrdMap[uniqOrds[u]] = uniqOrds[u - 1];
    var firstDate = items[0].date, lastDate = items[items.length - 1].date, copyLines = [tr('📅 جدول امتحانات الطالب: ', '📅 Exam Schedule for Student: ') + sid], rowsHtml = '', mobileCardsHtml = '';
    items.forEach(function (it, idx) {
      var prevO = prevOrdMap[it.ord], gap = prevO !== undefined ? effectiveGap(prevO, it.ord, nonStudyOrds) : null, isDoubleDay = (dateCounts[it.date] || 0) >= 2, gapText = '', gapCls = 'sp-b-green', itemStateCls = '';
      if (gap === null) { gapText = tr('أول امتحان', 'First Exam'); gapCls = 'sp-b-blue'; itemStateCls = ' is-first'; }
      else if (gap === 0) { gapText = tr('0 يوم (يوم متتالٍ)', '0 days (Back-to-back)'); gapCls = 'sp-b-amber'; itemStateCls = ' is-warn'; }
      else if (gap === 1) gapText = tr('يوم مذاكرة واحد', '1 study day'); else gapText = gap + ' ' + tr('أيام مذاكرة', 'study days');
      if (isDoubleDay) itemStateCls = ' is-warn';
      var gapBadge = '<span class="sp-badge ' + gapCls + '">' + esc(gapText) + '</span>';
      var perText = hasAnyPeriod ? (it.period === 2 ? tr('فترة 2', 'Period 2') : tr('فترة 1', 'Period 1')) : '';
      var perBadge = hasAnyPeriod ? (' <span class="sp-badge ' + (isDoubleDay ? 'sp-b-amber' : 'sp-b-blue') + '">' + esc(perText) + '</span>') : '';
      copyLines.push((idx + 1) + '. ' + it.course + ' — ' + dayName(it.date) + ' ' + it.date + (perText ? (' (' + perText + ')') : '') + ' [' + gapText + ']');
      rowsHtml += '<tr><td class="sp-num">' + (idx + 1) + '</td><td><b>' + esc(it.course) + '</b></td><td><b>' + esc(dayName(it.date)) + '</b> <span class="sp-date-sub">' + esc(it.date) + '</span>' + perBadge + '</td><td>' + gapBadge + '</td></tr>';
      mobileCardsHtml += '<div class="sp-exam-item' + itemStateCls + '"><div class="sp-exam-top"><div class="sp-exam-title">' + esc(it.course) + '</div><span class="sp-exam-idx">' + (idx + 1) + '</span></div><div class="sp-exam-meta"><div class="sp-exam-date">📅 ' + esc(dayName(it.date)) + ' <span class="sp-date-sub">' + esc(it.date) + '</span>' + perBadge + '</div><div>' + gapBadge + '</div></div></div>';
    });
    var arrow = currentLang === 'en' ? ' → ' : ' ← ';
    var totalCourses = (portalData.c || []).length;
    out.innerHTML = renderViewTabsHtml(items.length, totalCourses) +
      '<div class="sp-card"><div class="sp-card-head"><div><h2 style="margin:0 0 4px;font-size:18.5px;">' + esc(tr('جدول الطالب: ', 'Student Timetable: ')) + '<span class="sp-id-pill">' + esc(sid) + '</span></h2><div class="sp-sub-meta"><span class="sp-meta-chip">📚 ' + items.length + ' ' + esc(tr('امتحانات', 'exams')) + '</span><span class="sp-meta-chip">🗓️ ' + esc(firstDate + arrow + lastDate) + '</span></div></div><div class="sp-card-actions no-print"><button type="button" id="spCopyTextBtn" class="sp-btn-sec sp-btn-outline">' + esc(tr('📋 نسخ جدولي', '📋 Copy Text')) + '</button><button type="button" id="spPrintBtn" class="sp-btn-sec">' + esc(tr('🖨️ طباعة / PDF', '🖨️ Print / PDF')) + '</button></div></div><div id="spCopyToast" class="sp-copy-toast hidden"></div><div class="sp-mobile-list">' + mobileCardsHtml + '</div><div class="sp-table-wrap"><table class="sp-table"><thead><tr><th>#</th><th>' + esc(tr('المادة', 'Course')) + '</th><th>' + esc(tr('اليوم والتاريخ', 'Day & Date')) + '</th><th>' + esc(tr('أيام المذاكرة قبل الامتحان', 'Study Days Before')) + '</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div></div>';
    bindViewTabEvents();
    if ($('spPrintBtn')) $('spPrintBtn').onclick = function () { window.print(); };
    if ($('spCopyTextBtn')) $('spCopyTextBtn').onclick = function () {
      copyTextWithFeedback(copyLines.join('\n'), 'spCopyToast', tr('✓ تم نسخ جدولك بنجاح — يمكنك لصقه في الملاحظات أو واتساب.', '✓ Schedule copied!'), tr('⚠️ تعذر النسخ التلقائي؛ استخدم «طباعة / PDF» أو لقطة شاشة.', '⚠️ Automatic copy unavailable; use Print/PDF.'));
    };
  }
  function renderStudentSchedule(sidRaw) {
    var out = $('spResult'); if (!out) return;
    var sid = String(sidRaw || '').trim();
    if (!sid) { out.innerHTML = '<div class="sp-msg sp-warn">' + esc(tr('يرجى كتابة كود الطالب أولًا.', 'Please enter your Student ID first.')) + '</div>'; return; }
    if (!portalData || !portalData.e) { out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم تحميل بيانات الجدول من الرابط.', 'Schedule data is not loaded.')) + '</div>'; return; }
    var resolved = resolveStudentId(sid);
    if (!resolved.idxs) {
      activeSid = '';
      out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم العثور على جدول للكود «' + sid + '». تأكد من كتابة الكود بشكل صحيح.', 'No schedule found for "' + sid + '".')) + '</div>';
      return;
    }
    activeSid = resolved.sid;
    activeView = 'personal';
    try { localStorage.setItem(LAST_ID_KEY, activeSid); } catch (_) {}
    renderCurrentView();
  }
  async function fetchShortPortalWithRetry(wUrl, shortId) {
    var maxAttempts = 3, lastErr = null;
    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      try { var r = await fetch(wUrl + '/get?id=' + encodeURIComponent(shortId) + (attempt > 1 ? ('&_r=' + Date.now()) : ''), { cache: 'no-store' }); if (r.ok) return await r.json(); if (r.status === 404 && attempt < maxAttempts) { await sleep(1200 * attempt); continue; } var err = new Error(r.status === 404 ? 'NOT_FOUND' : ('HTTP_' + r.status)); err.code = r.status === 404 ? 'NOT_FOUND' : 'SERVER'; throw err; }
      catch (e) { lastErr = e; if (e && e.code === 'NOT_FOUND' && attempt >= maxAttempts) throw e; if (attempt < maxAttempts) await sleep(1000 * attempt); }
    }
    throw lastErr || new Error('NETWORK');
  }
  async function loadPortalData() {
    setStatusBanner({ cls: 'sp-msg sp-info', ar: '⏳ جاري تحميل بيانات جدول الامتحانات...', en: '⏳ Loading exam timetable data...' });
    try {
      var params = new URLSearchParams(window.location.search), shortId = sanitizeShortId(params.get('id')), wUrl = normalizeWorkerUrl(global.SITE_CONFIG && global.SITE_CONFIG.studentPortalWorkerUrl);
      if (shortId && wUrl) portalData = await fetchShortPortalWithRetry(wUrl, shortId);
      else if (window.location.hash) portalData = await decodeHashPayload(window.location.hash);
      if (!portalData || !portalData.e) { setStatusBanner({ cls: 'sp-msg sp-warn', ar: 'هذا الرابط لا يحتوي على بيانات جدول امتحانات. يُرجى فتح الرابط المرسل من شؤون الطلاب.', en: 'This link does not contain timetable data.' }); if ($('spSearchForm')) $('spSearchForm').classList.add('hidden'); return; }
      setStatusBanner(null); if ($('spSearchForm')) $('spSearchForm').classList.remove('hidden'); applyLangUI();
      try { var prevSid = localStorage.getItem(LAST_ID_KEY); if (prevSid && $('spCodeInput') && !$('spCodeInput').value && portalData.e[prevSid]) { $('spCodeInput').value = prevSid; renderStudentSchedule(prevSid); } } catch (_) {}
    } catch (err) {
      var isNotFound = err && err.code === 'NOT_FOUND';
      setStatusBanner({ cls: 'sp-msg sp-err', ar: isNotFound ? 'الرابط غير صالح أو انتهت صلاحيته (أو ما زال قيد المزامنة — جرّب إعادة المحاولة بعد لحظة).' : 'تعذر الاتصال بالخادم لتحميل الجدول. تأكد من اتصالك بالإنترنت واضغط «إعادة المحاولة».', en: isNotFound ? 'Link invalid or expired.' : 'Connection error. Tap Retry.', retry: true });
      if ($('spSearchForm')) $('spSearchForm').classList.add('hidden');
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    if ((localStorage.getItem(THEME_KEY) || localStorage.getItem('smart_scheduler_theme')) === 'dark') document.body.classList.add('dark');
    applyLangUI(); startDhikrAutoRotate();
    if ($('spLangBtn')) $('spLangBtn').onclick = function () { currentLang = currentLang === 'ar' ? 'en' : 'ar'; try { localStorage.setItem(LANG_KEY, currentLang); localStorage.setItem('smart_scheduler_lang', currentLang); } catch (_) {} applyLangUI(); if (activeSid || activeView === 'full') renderCurrentView(); };
    if ($('spThemeBtn')) $('spThemeBtn').onclick = function () { document.body.classList.toggle('dark'); var thv = document.body.classList.contains('dark') ? 'dark' : 'light'; try { localStorage.setItem(THEME_KEY, thv); localStorage.setItem('smart_scheduler_theme', thv); } catch (_) {} applyLangUI(); };
    if ($('spSearchForm')) $('spSearchForm').onsubmit = function (e) { e.preventDefault(); renderStudentSchedule($('spCodeInput') ? $('spCodeInput').value : ''); };
    if ($('spBrowseFullBtn')) $('spBrowseFullBtn').onclick = function () { if (!portalData) return; activeView = 'full'; renderCurrentView(); };
    if ($('spDhikrCard')) $('spDhikrCard').addEventListener('pointerdown', function () { dhikrPaused = true; });
    if ($('spDhikrText')) $('spDhikrText').onclick = function () { dhikrPaused = true; rotateDhikrSmooth(); };
    if ($('spDhikrNextBtn')) $('spDhikrNextBtn').onclick = function () { dhikrPaused = true; rotateDhikrSmooth(); };
    if ($('spDhikrCountBtn')) $('spDhikrCountBtn').onclick = function () { dhikrPaused = true; dhikrPrefs.count++; saveDhikrPrefs(); syncDhikrUI(); if (portalDhikrUI.vibrate && navigator && typeof navigator.vibrate === 'function') { try { navigator.vibrate(15); } catch (_) {} } };
    if ($('spDhikrVibBtn')) $('spDhikrVibBtn').onclick = function () { portalDhikrUI.vibrate = !portalDhikrUI.vibrate; savePortalDhikrUI(); syncDhikrUI(); };
    if ($('spDhikrHideBtn')) $('spDhikrHideBtn').onclick = function () { portalDhikrUI.hidden = true; savePortalDhikrUI(); syncDhikrUI(); };
    if ($('spShowDhikrBtn')) $('spShowDhikrBtn').onclick = function () { portalDhikrUI.hidden = false; dhikrPaused = false; savePortalDhikrUI(); syncDhikrUI(); };
    loadPortalData();
  });
})(typeof window !== 'undefined' ? window : this);
