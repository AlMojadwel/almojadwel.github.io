// Smart Scheduler (المُجدول) — Student Exam Portal (Mobile-First + Resilient Loader + Dhikr)
(function (global) {
  'use strict';

  var currentLang = (localStorage.getItem('smart_scheduler_lang') === 'en') ? 'en' : 'ar';
  var LAST_ID_KEY = 'smart_scheduler_portal_last_sid_v1';
  var DHIKR_PREF_KEY = 'scheduler3000_dhikr_prefs_v1';
  var portalData = null;
  var lastStatusState = null;

  var ADHKAR_LIST = [
    'اللهم صلِّ وسلم وبارك على نبينا محمد ﷺ',
    'اللهم لا سهل إلا ما جعلته سهلًا، وأنت تجعل الحزن إذا شئت سهلًا',
    'سبحان الله وبحمده، سبحان الله العظيم',
    'أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه',
    'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير',
    'لا حول ولا قوة إلا بالله العلي العظيم',
    'الحمد لله حمدًا كثيرًا طيبًا مباركًا فيه',
    'ربِّ اشرح لي صدري ويسّر لي أمري'
  ];

  var dhikrIdx = Math.floor(Math.random() * ADHKAR_LIST.length);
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

  function $(id) { return document.getElementById(id); }
  function tr(ar, en) { return currentLang === 'en' ? en : ar; }
  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function normalizeWorkerUrl(rawUrl) {
    var u = String(rawUrl || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u.replace(/\/+$/, '');
  }

  function sanitizeShortId(rawId) {
    return String(rawId || '').trim().replace(/[^a-zA-Z0-9_-].*$/, '');
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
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

  function syncDhikrUI() {
    if ($('spDhikrText')) {
      $('spDhikrText').textContent = '✨ ' + ADHKAR_LIST[dhikrIdx % ADHKAR_LIST.length];
    }
    if ($('spDhikrCount')) {
      $('spDhikrCount').textContent = String(dhikrPrefs.count);
    }
    if ($('spDhikrNextBtn')) {
      $('spDhikrNextBtn').textContent = tr('🔄 ذكر آخر', '🔄 Next Dhikr');
    }
    if ($('spDhikrCountBtn')) {
      $('spDhikrCountBtn').innerHTML = tr('📿 سبّحت', '📿 Count') + ' (<span id="spDhikrCount">' + dhikrPrefs.count + '</span>)';
    }
  }

  function setStatusBanner(stateObj) {
    lastStatusState = stateObj;
    var statusEl = $('spLoadStatus');
    if (!statusEl) return;
    if (!stateObj) {
      statusEl.className = 'hidden';
      statusEl.innerHTML = '';
      return;
    }
    statusEl.className = stateObj.cls;
    if (stateObj.retry) {
      statusEl.innerHTML =
        '<div class="sp-msg-row">' +
          '<span>' + esc(tr(stateObj.ar, stateObj.en)) + '</span>' +
          '<button type="button" id="spRetryBtn" class="sp-btn-sec">' + esc(tr('🔄 إعادة المحاولة', '🔄 Retry')) + '</button>' +
        '</div>';
      if ($('spRetryBtn')) {
        $('spRetryBtn').onclick = function () { loadPortalData(); };
      }
    } else {
      statusEl.textContent = tr(stateObj.ar, stateObj.en);
    }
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
    syncDhikrUI();
    if (lastStatusState) setStatusBanner(lastStatusState);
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

    try { localStorage.setItem(LAST_ID_KEY, sid); } catch (_) {}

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
    var copyLines = [tr('📅 جدول امتحانات الطالب: ', '📅 Exam Schedule for Student: ') + sid];

    var rowsHtml = '';
    var mobileCardsHtml = '';

    items.forEach(function (it, idx) {
      var prevO = prevOrdMap[it.ord];
      var gap = prevO !== undefined ? effectiveGap(prevO, it.ord, nonStudyOrds) : null;
      var isDoubleDay = (dateCounts[it.date] || 0) >= 2;
      var gapText = '';
      var gapCls = 'sp-b-green';
      var itemStateCls = '';
      if (gap === null) {
        gapText = tr('أول امتحان', 'First Exam');
        gapCls = 'sp-b-blue';
        itemStateCls = ' is-first';
      } else if (gap === 0) {
        gapText = tr('0 يوم (يوم متتالٍ)', '0 days (Back-to-back)');
        gapCls = 'sp-b-amber';
        itemStateCls = ' is-warn';
      } else if (gap === 1) {
        gapText = tr('يوم مذاكرة واحد', '1 study day');
      } else {
        gapText = gap + ' ' + tr('أيام مذاكرة', 'study days');
      }
      if (isDoubleDay) itemStateCls = ' is-warn';

      var gapBadge = '<span class="sp-badge ' + gapCls + '">' + esc(gapText) + '</span>';
      var perText = hasAnyPeriod ? (it.period === 2 ? tr('فترة 2', 'Period 2') : tr('فترة 1', 'Period 1')) : '';
      var perBadge = hasAnyPeriod
        ? (' <span class="sp-badge ' + (isDoubleDay ? 'sp-b-amber' : 'sp-b-blue') + '">' + esc(perText) + '</span>')
        : '';

      copyLines.push((idx + 1) + '. ' + it.course + ' — ' + dayName(it.date) + ' ' + it.date + (perText ? (' (' + perText + ')') : '') + ' [' + gapText + ']');

      rowsHtml += '<tr>' +
        '<td class="sp-num">' + (idx + 1) + '</td>' +
        '<td><b>' + esc(it.course) + '</b></td>' +
        '<td><b>' + esc(dayName(it.date)) + '</b> <span class="sp-date-sub">' + esc(it.date) + '</span>' + perBadge + '</td>' +
        '<td>' + gapBadge + '</td>' +
      '</tr>';

      mobileCardsHtml +=
        '<div class="sp-exam-item' + itemStateCls + '">' +
          '<div class="sp-exam-top">' +
            '<div class="sp-exam-title">' + esc(it.course) + '</div>' +
            '<span class="sp-exam-idx">' + (idx + 1) + '</span>' +
          '</div>' +
          '<div class="sp-exam-meta">' +
            '<div class="sp-exam-date">📅 ' + esc(dayName(it.date)) + ' <span class="sp-date-sub">' + esc(it.date) + '</span>' + perBadge + '</div>' +
            '<div>' + gapBadge + '</div>' +
          '</div>' +
        '</div>';
    });

    var arrow = currentLang === 'en' ? ' → ' : ' ← ';
    out.innerHTML =
      '<div class="sp-card">' +
        '<div class="sp-card-head">' +
          '<div>' +
            '<h2 style="margin:0 0 4px;font-size:19px;">' + esc(tr('جدول الطالب: ', 'Student Timetable: ')) + '<span class="sp-id-pill">' + esc(sid) + '</span></h2>' +
            '<div class="sp-sub-meta">' +
              '<span class="sp-meta-chip">📚 ' + items.length + ' ' + esc(tr('امتحانات', 'exams')) + '</span>' +
              '<span class="sp-meta-chip">🗓️ ' + esc(firstDate + arrow + lastDate) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="sp-card-actions no-print">' +
            '<button type="button" id="spCopyTextBtn" class="sp-btn-sec sp-btn-outline">' + esc(tr('📋 نسخ جدولي', '📋 Copy Text')) + '</button>' +
            '<button type="button" id="spPrintBtn" class="sp-btn-sec">' + esc(tr('🖨️ طباعة / PDF', '🖨️ Print / PDF')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div id="spCopyToast" class="sp-copy-toast hidden"></div>' +
        '<div class="sp-mobile-list">' + mobileCardsHtml + '</div>' +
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
    if ($('spCopyTextBtn')) {
      $('spCopyTextBtn').onclick = function () {
        var txt = copyLines.join('\n');
        var doneMsg = tr('✓ تم نسخ جدولك بنجاح — يمكنك لصقه في الملاحظات أو واتساب.', '✓ Schedule copied — paste it into Notes or WhatsApp.');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            if ($('spCopyToast')) { $('spCopyToast').textContent = doneMsg; $('spCopyToast').classList.remove('hidden'); }
          }).catch(function () {});
        }
      };
    }
  }

  async function fetchShortPortalWithRetry(wUrl, shortId) {
    var maxAttempts = 3;
    var lastErr = null;
    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        var url = wUrl + '/get?id=' + encodeURIComponent(shortId) + (attempt > 1 ? ('&_r=' + Date.now()) : '');
        var r = await fetch(url, { cache: 'no-store' });
        if (r.ok) {
          return await r.json();
        }
        if (r.status === 404 && attempt < maxAttempts) {
          await sleep(1200 * attempt);
          continue;
        }
        var err = new Error(r.status === 404 ? 'NOT_FOUND' : ('HTTP_' + r.status));
        err.code = r.status === 404 ? 'NOT_FOUND' : 'SERVER';
        throw err;
      } catch (e) {
        lastErr = e;
        if (e && e.code === 'NOT_FOUND' && attempt >= maxAttempts) throw e;
        if (attempt < maxAttempts) {
          await sleep(1000 * attempt);
        }
      }
    }
    throw lastErr || new Error('NETWORK');
  }

  async function loadPortalData() {
    setStatusBanner({
      cls: 'sp-msg sp-info',
      ar: '⏳ جاري تحميل بيانات جدول الامتحانات...',
      en: '⏳ Loading exam timetable data...'
    });
    try {
      var params = new URLSearchParams(window.location.search);
      var shortId = sanitizeShortId(params.get('id'));
      var wUrl = normalizeWorkerUrl(global.SITE_CONFIG && global.SITE_CONFIG.studentPortalWorkerUrl);

      if (shortId && wUrl) {
        portalData = await fetchShortPortalWithRetry(wUrl, shortId);
      } else if (window.location.hash) {
        portalData = await decodeHashPayload(window.location.hash);
      }

      if (!portalData || !portalData.e) {
        setStatusBanner({
          cls: 'sp-msg sp-warn',
          ar: 'هذا الرابط لا يحتوي على بيانات جدول امتحانات. يُرجى فتح الرابط المرسل من شؤون الطلاب.',
          en: 'This link does not contain timetable data. Please open the official link shared by Student Affairs.'
        });
        if ($('spSearchForm')) $('spSearchForm').classList.add('hidden');
        return;
      }

      setStatusBanner(null);
      if ($('spSearchForm')) $('spSearchForm').classList.remove('hidden');
      applyLangUI();

      // Auto-fill last searched Student ID if it exists in this cohort
      try {
        var prevSid = localStorage.getItem(LAST_ID_KEY);
        if (prevSid && $('spCodeInput') && !$('spCodeInput').value && portalData.e[prevSid]) {
          $('spCodeInput').value = prevSid;
          renderStudentSchedule(prevSid);
        }
      } catch (_) {}
    } catch (err) {
      var isNotFound = err && err.code === 'NOT_FOUND';
      setStatusBanner({
        cls: 'sp-msg sp-err',
        ar: isNotFound
          ? 'الرابط غير صالح أو انتهت صلاحيته (أو ما زال قيد المزامنة — جرّب إعادة المحاولة بعد لحظة).'
          : 'تعذر الاتصال بالخادم لتحميل الجدول. تأكد من اتصالك بالإنترنت واضغط «إعادة المحاولة».',
        en: isNotFound
          ? 'Link is invalid or expired (or still syncing — try retrying in a moment).'
          : 'Could not connect to load the timetable. Check your internet connection and tap Retry.',
        retry: true
      });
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
    if ($('spDhikrText')) {
      $('spDhikrText').onclick = function () {
        dhikrIdx = (dhikrIdx + 1) % ADHKAR_LIST.length;
        syncDhikrUI();
      };
    }
    if ($('spDhikrNextBtn')) {
      $('spDhikrNextBtn').onclick = function () {
        dhikrIdx = (dhikrIdx + 1) % ADHKAR_LIST.length;
        syncDhikrUI();
      };
    }
    if ($('spDhikrCountBtn')) {
      $('spDhikrCountBtn').onclick = function () {
        dhikrPrefs.count++;
        saveDhikrPrefs();
        syncDhikrUI();
      };
    }

    loadPortalData();
  });
})(typeof window !== 'undefined' ? window : this);
