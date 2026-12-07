// Smart Scheduler (المُجدول) — Student Exam Portal (Desktop & Mobile Balanced + Smart 10s Fade Dhikr + Resilient Loader)
(function (global) {
  'use strict';
  var LANG_KEY = 'scheduler3000_lang_v1', THEME_KEY = 'scheduler3000_theme_v1', LAST_ID_KEY = 'smart_scheduler_portal_last_sid_v1', DHIKR_PREF_KEY = 'scheduler3000_dhikr_prefs_v1', PORTAL_DHIKR_KEY = 'smart_scheduler_portal_dhikr_ui_v1';
  var currentLang = ((localStorage.getItem(LANG_KEY) || localStorage.getItem('smart_scheduler_lang')) === 'en') ? 'en' : 'ar', portalData = null, lastStatusState = null;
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
    if ($('spSubtitle')) $('spSubtitle').textContent = (portalData && portalData.t) ? portalData.t : tr('منصة المُجدول — عرض جدولك الشخصي وأيام المذاكرة', 'Smart Scheduler — Personal Exam Timetable');
    if ($('spLangBtn')) $('spLangBtn').textContent = currentLang === 'en' ? '🌐 عربي' : '🌐 EN';
    if ($('spThemeBtn')) $('spThemeBtn').textContent = document.body.classList.contains('dark') ? tr('☀️ فاتح', '☀️ Light') : tr('🌙 ليلي', '🌙 Dark');
    if ($('spCodeLabel')) $('spCodeLabel').textContent = tr('أدخل كود الطالب', 'Enter Your Student ID');
    if ($('spCodeInput')) $('spCodeInput').placeholder = tr('مثال: 20240015', 'e.g., 20240015');
    if ($('spSearchBtn')) $('spSearchBtn').textContent = tr('🔍 عرض جدولي', '🔍 View My Schedule');
    if ($('spPrivacyNote')) $('spPrivacyNote').textContent = tr('🔒 للخصوصية: يتم البحث بكود الطالب فقط دون عرض أسماء أو بيانات طلاب آخرين.', '🔒 Privacy: Search is by Student ID only.');
    if ($('spFooterBrand')) $('spFooterBrand').textContent = tr('منصة المُجدول', 'Smart Scheduler');
    if ($('aboutBtn')) $('aboutBtn').textContent = tr('ℹ️ عن المشروع', 'ℹ️ About');
    if ($('closeAboutModal')) $('closeAboutModal').textContent = tr('إغلاق ×', 'Close ×');
    if (global.AboutModal && typeof global.AboutModal.render === 'function') global.AboutModal.render();
    syncDhikrUI(); if (lastStatusState) setStatusBanner(lastStatusState);
  }
  function renderStudentSchedule(sidRaw) {
    var out = $('spResult'); if (!out) return;
    var sid = String(sidRaw || '').trim();
    if (!sid) { out.innerHTML = '<div class="sp-msg sp-warn">' + esc(tr('يرجى كتابة كود الطالب أولًا.', 'Please enter your Student ID first.')) + '</div>'; return; }
    if (!portalData || !portalData.e) { out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم تحميل بيانات الجدول من الرابط.', 'Schedule data is not loaded.')) + '</div>'; return; }
    var idxs = portalData.e[sid];
    if (!idxs) { var low = sid.toLowerCase(), keys = Object.keys(portalData.e); for (var k = 0; k < keys.length; k++) if (keys[k].toLowerCase() === low) { sid = keys[k]; idxs = portalData.e[sid]; break; } }
    if (!idxs || !idxs.length) { out.innerHTML = '<div class="sp-msg sp-err">' + esc(tr('لم يتم العثور على جدول للكود «' + sid + '». تأكد من كتابة الكود بشكل صحيح.', 'No schedule found for "' + sid + '".')) + '</div>'; return; }
    try { localStorage.setItem(LAST_ID_KEY, sid); } catch (_) {}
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
    out.innerHTML = '<div class="sp-card"><div class="sp-card-head"><div><h2 style="margin:0 0 4px;font-size:19px;">' + esc(tr('جدول الطالب: ', 'Student Timetable: ')) + '<span class="sp-id-pill">' + esc(sid) + '</span></h2><div class="sp-sub-meta"><span class="sp-meta-chip">📚 ' + items.length + ' ' + esc(tr('امتحانات', 'exams')) + '</span><span class="sp-meta-chip">🗓️ ' + esc(firstDate + arrow + lastDate) + '</span></div></div><div class="sp-card-actions no-print"><button type="button" id="spCopyTextBtn" class="sp-btn-sec sp-btn-outline">' + esc(tr('📋 نسخ جدولي', '📋 Copy Text')) + '</button><button type="button" id="spPrintBtn" class="sp-btn-sec">' + esc(tr('🖨️ طباعة / PDF', '🖨️ Print / PDF')) + '</button></div></div><div id="spCopyToast" class="sp-copy-toast hidden"></div><div class="sp-mobile-list">' + mobileCardsHtml + '</div><div class="sp-table-wrap"><table class="sp-table"><thead><tr><th>#</th><th>' + esc(tr('المادة', 'Course')) + '</th><th>' + esc(tr('اليوم والتاريخ', 'Day & Date')) + '</th><th>' + esc(tr('أيام المذاكرة قبل الامتحان', 'Study Days Before')) + '</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div></div>';
    if ($('spPrintBtn')) $('spPrintBtn').onclick = function () { window.print(); };
    if ($('spCopyTextBtn')) $('spCopyTextBtn').onclick = function () {
      var txt = copyLines.join('\n'), doneMsg = tr('✓ تم نسخ جدولك بنجاح — يمكنك لصقه في الملاحظات أو واتساب.', '✓ Schedule copied!'), failMsg = tr('⚠️ تعذر النسخ التلقائي؛ استخدم «طباعة / PDF» أو لقطة شاشة.', '⚠️ Automatic copy unavailable; use Print/PDF.');
      function showCopyStatus(ok) { var el = $('spCopyToast'); if (!el) return; el.textContent = ok ? doneMsg : failMsg; el.style.color = ok ? 'var(--green)' : 'var(--amber)'; el.classList.remove('hidden'); }
      function fallbackCopy() { try { var ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length); var ok = document.execCommand('copy'); document.body.removeChild(ta); showCopyStatus(!!ok); } catch (_) { showCopyStatus(false); } }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { showCopyStatus(true); }).catch(fallbackCopy); else fallbackCopy();
    };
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
    if ($('spLangBtn')) $('spLangBtn').onclick = function () { currentLang = currentLang === 'ar' ? 'en' : 'ar'; try { localStorage.setItem(LANG_KEY, currentLang); localStorage.setItem('smart_scheduler_lang', currentLang); } catch (_) {} applyLangUI(); if ($('spCodeInput') && $('spCodeInput').value.trim()) renderStudentSchedule($('spCodeInput').value); };
    if ($('spThemeBtn')) $('spThemeBtn').onclick = function () { document.body.classList.toggle('dark'); var thv = document.body.classList.contains('dark') ? 'dark' : 'light'; try { localStorage.setItem(THEME_KEY, thv); localStorage.setItem('smart_scheduler_theme', thv); } catch (_) {} applyLangUI(); };
    if ($('spSearchForm')) $('spSearchForm').onsubmit = function (e) { e.preventDefault(); renderStudentSchedule($('spCodeInput') ? $('spCodeInput').value : ''); };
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
