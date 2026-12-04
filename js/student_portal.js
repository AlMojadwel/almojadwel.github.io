// Smart Scheduler (المُجدول) — Student Exam Portal (Privacy-First)
(function (global) {
  'use strict';

  var currentLang = (localStorage.getItem('smart_scheduler_lang') === 'en') ? 'en' : 'ar';
  var portalData = null;
  var lastStatusState = null;

  function $(id) { return document.getElementById(id); }
  function tr(ar, en) { return currentLang === 'en' ? en : ar; }
  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function base64UrlToBytes(b64u) {
    var b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function decodeHashPayload(hashStr) {
    if (!hashStr) return null;
    if (hashStr.indexOf('#z=') === 0) {
      var raw = base64UrlToBytes(hashStr.slice(3));
      if (typeof DecompressionStream === 'undefined') {
        throw new Error(tr('متصفحك قديم ولا يدعم فك ضغط الرابط. يُرجى استخدام متصفح حديث مثل Chrome أو Edge أو Safari.', 'Your browser is too old to decode compressed links. Please open with a modern browser.'));
      }
      var ds = new DecompressionStream('deflate-raw');
      var writer = ds.writable.getWriter();
      writer.write(raw);
      writer.close();
      var text = await new Response(ds.readable).text();
      return JSON.parse(text);
    }
    if (hashStr.indexOf('#j=') === 0) {
      var bytes = base64UrlToBytes(hashStr.slice(3));
      var jsonStr = new TextDecoder().decode(bytes);
      return JSON.parse(jsonStr);
    }
    return null;
  }

  function isoToOrd(iso) {
    var p = String(iso || '').split('-');
    return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
  }

  function dayName(iso) {
    var p = String(iso || '').split('-');
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).getUTCDay();
    var ar = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return currentLang === 'en' ? en[d] : ar[d];
  }

  function effectiveGap(ordA, ordB, nonStudyOrds) {
    if (ordB <= ordA) return 0;
    var raw = (ordB - ordA) - 1;
    if (!nonStudyOrds || !nonStudyOrds.length || raw <= 0) return Math.max(0, raw);
    var ex = 0;
    for (var i = 0; i < nonStudyOrds.length; i++) {
      if (nonStudyOrds[i] > ordA && nonStudyOrds[i] < ordB) ex++;
    }
    return Math.max(0, raw - ex);
  }

  function applyLangUI() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';
    if ($('spTitle')) $('spTitle').textContent = tr('بوابة جدول الامتحانات للطلاب', 'Student Exam Timetable Portal');
    if ($('spSubtitle')) $('spSubtitle').textContent = (portalData && portalData.t) ? portalData.t : tr('منصة المُجدول — عرض جدولك الشخصي وأيام المذاكرة', 'Smart Scheduler — Personal Exam Timetable');
    if ($('spLangBtn')) $('spLangBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('spThemeBtn')) $('spThemeBtn').textContent = document.body.classList.contains('dark') ? tr('☀️ فاتح', '☀️ Light') : tr('🌙 ليلي', '🌙 Dark');
    if ($('spCodeLabel')) $('spCodeLabel').textContent = tr('أدخل كود الطالب / رقم الجلوس', 'Enter Your Student ID');
    if ($('spCodeInput')) $('spCodeInput').placeholder = tr('مثال: 20240015', 'e.g., 20240015');
    if ($('spSearchBtn')) $('spSearchBtn').textContent = tr('🔍 عرض جدولي', '🔍 View My Schedule');
    if ($('spPrivacyNote')) $('spPrivacyNote').textContent = tr('🔒 للخصوصية: يتم البحث بكود الطالب فقط دون عرض أسماء أو بيانات طلاب آخرين.', '🔒 Privacy: Search is by Student ID only; no names or other students’ schedules are shown.');
    if (lastStatusState && $('spLoadStatus')) {
      $('spLoadStatus').className = lastStatusState.cls;
      $('spLoadStatus').textContent = tr(lastStatusState.ar, lastStatusState.en);
    }
  }

  function renderStudentSchedule(sidRaw) {
    var out = $('spResult');
    if (!out) return;
    var sid = String(sidRaw || '').trim();
    if (!sid) {
      out.innerHTML = '<div class="sp-msg sp-warn">' + esc(tr('يرجى كتابة كود الطالب أولًا.', 'Please enter your Student ID first.')) + '</div>';
      return;
    }
    if (!portalData || !portalData.e) {
      out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم تحميل بيانات الجدول من الرابط.', 'Schedule data is not loaded from the link.')) + '</div>';
      return;
    }

    var idxs = portalData.e[sid];
    if (!idxs) {
      var low = sid.toLowerCase();
      var keys = Object.keys(portalData.e);
      for (var k = 0; k < keys.length; k++) {
        if (keys[k].toLowerCase() === low) {
          sid = keys[k];
          idxs = portalData.e[sid];
          break;
        }
      }
    }
    if (!idxs || !idxs.length) {
      out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم العثور على جدول للكود «' + sid + '». تأكد من كتابة الكود بشكل صحيح.', 'No schedule found for Student ID "' + sid + '". Please double-check your ID.')) + '</div>';
      return;
    }

    var nonStudyOrds = (portalData.n || []).map(isoToOrd);
    var items = idxs.map(function (ci) {
      var rawSlot = String(portalData.s[ci] || '');
      var parts = rawSlot.split('|');
      var iso = parts[0];
      var per = parts.length > 1 ? Number(parts[1]) : 1;
      return {
        course: portalData.c[ci],
        date: iso,
        period: per,
        ord: isoToOrd(iso),
        hasPeriod: parts.length > 1
      };
    }).sort(function (a, b) {
      return (a.ord - b.ord) || (a.period - b.period) || a.course.localeCompare(b.course);
    });

    var hasAnyPeriod = items.some(function (x) { return x.hasPeriod; });
    var dateCounts = {};
    items.forEach(function (x) { dateCounts[x.date] = (dateCounts[x.date] || 0) + 1; });

    var uniqOrds = Array.from(new Set(items.map(function (x) { return x.ord; }))).sort(function (a, b) { return a - b; });
    var prevOrdMap = {};
    for (var u = 1; u < uniqOrds.length; u++) prevOrdMap[uniqOrds[u]] = uniqOrds[u - 1];

    var firstDate = items[0].date;
    var lastDate = items[items.length - 1].date;

    var rowsHtml = items.map(function (it, idx) {
      var prevO = prevOrdMap[it.ord];
      var gap = prevO !== undefined ? effectiveGap(prevO, it.ord, nonStudyOrds) : null;
      var isDoubleDay = (dateCounts[it.date] || 0) >= 2;
      var gapBadge = '';
      if (gap === null) {
        gapBadge = '<span class="sp-badge sp-b-blue">' + esc(tr('أول امتحان', 'First Exam')) + '</span>';
      } else if (gap === 0) {
        gapBadge = '<span class="sp-badge sp-b-amber">' + esc(tr('0 يوم (يوم متتالٍ)', '0 days (Back-to-back)')) + '</span>';
      } else if (gap === 1) {
        gapBadge = '<span class="sp-badge sp-b-green">' + esc(tr('يوم مذاكرة واحد', '1 study day')) + '</span>';
      } else {
        gapBadge = '<span class="sp-badge sp-b-green">' + esc(gap + ' ' + tr('أيام مذاكرة', 'study days')) + '</span>';
      }
      var perBadge = hasAnyPeriod
        ? (' <span class="sp-badge ' + (isDoubleDay ? 'sp-b-amber' : 'sp-b-blue') + '">' + esc(it.period === 2 ? tr('فترة 2', 'Period 2') : tr('فترة 1', 'Period 1')) + '</span>')
        : '';
      return '<tr>' +
        '<td class="sp-num">' + (idx + 1) + '</td>' +
        '<td><b>' + esc(it.course) + '</b></td>' +
        '<td><b>' + esc(dayName(it.date)) + '</b> <span class="sp-date-sub">' + esc(it.date) + '</span>' + perBadge + '</td>' +
        '<td>' + gapBadge + '</td>' +
      '</tr>';
    }).join('');

    out.innerHTML =
      '<div class="sp-card">' +
        '<div class="sp-card-head">' +
          '<div>' +
            '<h2 style="margin:0 0 4px;">' + esc(tr('جدول الطالب: ', 'Student Timetable: ')) + '<span class="sp-id-pill">' + esc(sid) + '</span></h2>' +
            '<div class="sp-sub-meta">' + esc(tr('عدد الامتحانات: ', 'Exams: ')) + '<b>' + items.length + '</b> · ' + esc(tr('الفترة: ', 'Range: ')) + '<b>' + esc(firstDate) + ' → ' + esc(lastDate) + '</b></div>' +
          '</div>' +
          '<button type="button" id="spPrintBtn" class="sp-btn-sec no-print">' + esc(tr('🖨️ طباعة / حفظ PDF', '🖨️ Print / Save PDF')) + '</button>' +
        '</div>' +
        '<div class="sp-table-wrap">' +
          '<table class="sp-table">' +
            '<thead><tr>' +
              '<th>#</th>' +
              '<th>' + esc(tr('المادة', 'Course')) + '</th>' +
              '<th>' + esc(tr('اليوم والتاريخ', 'Day & Date')) + '</th>' +
              '<th>' + esc(tr('أيام المذاكرة قبل الامتحان', 'Study Days Before')) + '</th>' +
            '</tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    if ($('spPrintBtn')) {
      $('spPrintBtn').onclick = function () { window.print(); };
    }
  }

  async function loadPortalData() {
    var statusEl = $('spLoadStatus');
    try {
      var params = new URLSearchParams(window.location.search);
      var shortId = params.get('id');
      if (shortId && global.SITE_CONFIG && global.SITE_CONFIG.studentPortalWorkerUrl) {
        var wUrl = String(global.SITE_CONFIG.studentPortalWorkerUrl).replace(/\/+$/, '');
        var r = await fetch(wUrl + '/get?id=' + encodeURIComponent(shortId));
        if (!r.ok) throw new Error(tr('الرابط غير صالح أو انتهت صلاحيته.', 'Link is invalid or expired.'));
        portalData = await r.json();
      } else if (window.location.hash) {
        portalData = await decodeHashPayload(window.location.hash);
      }

      if (!portalData || !portalData.e) {
        lastStatusState = {
          cls: 'sp-msg sp-warn',
          ar: 'هذا الرابط لا يحتوي على بيانات جدول امتحانات. يُرجى فتح الرابط المرسل من شؤون الطلاب.',
          en: 'This link does not contain timetable data. Please open the official link shared by Student Affairs.'
        };
        if (statusEl) {
          statusEl.className = lastStatusState.cls;
          statusEl.textContent = tr(lastStatusState.ar, lastStatusState.en);
        }
        if ($('spSearchForm')) $('spSearchForm').classList.add('hidden');
        return;
      }

      lastStatusState = null;
      if (statusEl) statusEl.classList.add('hidden');
      applyLangUI();
    } catch (err) {
      lastStatusState = {
        cls: 'sp-msg sp-err',
        ar: (err && err.message) ? err.message : 'تعذر قراءة بيانات الجدول.',
        en: (err && err.message) ? err.message : 'Failed to load timetable data.'
      };
      if (statusEl) {
        statusEl.className = lastStatusState.cls;
        statusEl.textContent = tr(lastStatusState.ar, lastStatusState.en);
      }
      if ($('spSearchForm')) $('spSearchForm').classList.add('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (localStorage.getItem('smart_scheduler_theme') === 'dark') {
      document.body.classList.add('dark');
    }
    applyLangUI();

    if ($('spLangBtn')) {
      $('spLangBtn').onclick = function () {
        currentLang = currentLang === 'ar' ? 'en' : 'ar';
        try { localStorage.setItem('smart_scheduler_lang', currentLang); } catch (_) {}
        applyLangUI();
        if ($('spCodeInput') && $('spCodeInput').value.trim()) {
          renderStudentSchedule($('spCodeInput').value);
        }
      };
    }
    if ($('spThemeBtn')) {
      $('spThemeBtn').onclick = function () {
        document.body.classList.toggle('dark');
        try { localStorage.setItem('smart_scheduler_theme', document.body.classList.contains('dark') ? 'dark' : 'light'); } catch (_) {}
        applyLangUI();
      };
    }
    if ($('spSearchForm')) {
      $('spSearchForm').onsubmit = function (e) {
        e.preventDefault();
        renderStudentSchedule($('spCodeInput') ? $('spCodeInput').value : '');
      };
    }

    loadPortalData();
  });
})(typeof window !== 'undefined' ? window : this);
