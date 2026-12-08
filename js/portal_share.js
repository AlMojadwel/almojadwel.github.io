// Smart Scheduler (المُجدول) — Privacy-First Student Portal Link Builder (v3.6.8: In-Place Update + Silent Turnstile + Verified Copy Fallback)
(function (global) {
  'use strict';
  var PUBLISHED_LINKS_KEY = 'smart_scheduler_published_portals_v1';
  var turnstileLoadPromise = null;
  function isEn() { return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en'); }
  function tr(ar, en) { return isEn() ? en : ar; }
  function esc(str) { return String(str || '').replace(/[&<>"']/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]; }); }
  function loadPublishedLinks() { try { var arr = JSON.parse(localStorage.getItem(PUBLISHED_LINKS_KEY) || '[]'); return Array.isArray(arr) ? arr.filter(function (x) { return x && x.id && x.editToken && x.url; }) : []; } catch (_) { return []; } }
  function savePublishedLink(rec) { try { var list = loadPublishedLinks().filter(function (x) { return x.id !== rec.id; }); list.unshift(rec); if (list.length > 10) list = list.slice(0, 10); localStorage.setItem(PUBLISHED_LINKS_KEY, JSON.stringify(list)); } catch (_) {} }
  function bytesToBase64Url(bytes) { var bin = '', chunk = 0x8000; for (var i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  async function compressJsonToFragment(obj) {
    var rawBytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream !== 'undefined') { try { var cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter(); w.write(rawBytes); w.close(); return '#z=' + bytesToBase64Url(new Uint8Array(await new Response(cs.readable).arrayBuffer())); } catch (_) {} }
    return '#j=' + bytesToBase64Url(rawBytes);
  }
  function buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleLabel) {
    var courses = [], courseIdx = {}, rawSlots = [], hasAnyPeriod2 = false;
    Object.keys(schedule || {}).sort().forEach(function (c) {
      if (examRequired && examRequired[c] === false) return;
      var slotVal = String(schedule[c] || '').trim(); if (!slotVal) return;
      if (slotVal.indexOf('|2') >= 0) hasAnyPeriod2 = true;
      courseIdx[c] = courses.length; courses.push(c); rawSlots.push(slotVal);
    });
    var slots = hasAnyPeriod2 ? rawSlots : rawSlots.map(function (s) { return s.split('|')[0]; }), enroll = {}, studentCount = 0;
    Object.keys(registrations || {}).forEach(function (sid) {
      var list = registrations[sid] || [], idxs = [], seen = {};
      for (var i = 0; i < list.length; i++) { var ci = courseIdx[String(list[i] || '').trim()]; if (ci !== undefined && !seen[ci]) { seen[ci] = true; idxs.push(ci); } }
      if (idxs.length) { idxs.sort(function (a, b) { return a - b; }); enroll[String(sid).trim()] = idxs; studentCount++; }
    });
    return { payload: { v: 1, t: String(titleLabel || tr('جدول الامتحانات', 'Exam Schedule')).slice(0, 120), n: Array.from(new Set((nonStudyHolidays || []).filter(Boolean))).sort(), c: courses, s: slots, e: enroll }, studentCount: studentCount, courseCount: courses.length };
  }
  function getPortalBaseUrl() { try { return new URL('student.html', global.location.href).href; } catch (_) { return 'student.html'; } }
  function getWorkerBaseUrl() { var cfg = global.SITE_CONFIG || {}, u = String(cfg.studentPortalWorkerUrl || '').trim(); if (!u) return ''; if (!/^https?:\/\//i.test(u)) u = 'https://' + u; return u.replace(/\/+$/, ''); }
  function loadTurnstileApi() {
    if (global.turnstile) return Promise.resolve(global.turnstile);
    if (turnstileLoadPromise) return turnstileLoadPromise;
    turnstileLoadPromise = new Promise(function (resolve) {
      var sc = document.createElement('script');
      sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      sc.async = true; sc.defer = true;
      sc.onload = function () { resolve(global.turnstile || null); };
      sc.onerror = function () { resolve(null); };
      document.head.appendChild(sc);
    });
    return turnstileLoadPromise;
  }
  async function getTurnstileTokenIfConfigured() {
    var cfg = global.SITE_CONFIG || {}, siteKey = String(cfg.turnstileSiteKey || '').trim();
    if (!siteKey) return '';
    try {
      var api = await loadTurnstileApi();
      if (!api || typeof api.render !== 'function') return '';
      return await new Promise(function (resolve) {
        var box = document.createElement('div');
        box.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;';
        document.body.appendChild(box);
        var done = false, wid = null;
        function finish(tok) {
          if (done) return; done = true;
          try { if (wid !== null && api.remove) api.remove(wid); } catch (_) {}
          try { if (box.parentNode) box.parentNode.removeChild(box); } catch (_) {}
          resolve(tok || '');
        }
        setTimeout(function () { finish(''); }, 6000);
        try {
          wid = api.render(box, {
            sitekey: siteKey,
            execution: 'render',
            appearance: 'execute',
            callback: function (tok) { finish(tok); },
            'error-callback': function () { finish(''); },
            'expired-callback': function () { finish(''); }
          });
        } catch (_) { finish(''); }
      });
    } catch (_) { return ''; }
  }
  async function publishToCloudflareIfConfigured(payloadObj) {
    var wBase = getWorkerBaseUrl(); if (!wBase) return null;
    try {
      var headers = { 'Content-Type': 'application/json' };
      var tsTok = await getTurnstileTokenIfConfigured();
      if (tsTok) headers['X-Turnstile-Token'] = tsTok;
      var resp = await fetch(wBase + '/publish', { method: 'POST', headers: headers, body: JSON.stringify(payloadObj) });
      if (!resp.ok) return null;
      var data = await resp.json();
      if (data && data.id) {
        var fullUrl = getPortalBaseUrl() + '?id=' + encodeURIComponent(data.id);
        if (data.editToken) savePublishedLink({ id: data.id, editToken: data.editToken, url: fullUrl, title: payloadObj.t || '', updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') });
        return { url: fullUrl, id: data.id, editToken: data.editToken || null };
      }
    } catch (_) { return null; }
    return null;
  }
  async function updateCloudflareLink(linkRec, payloadObj) {
    var wBase = getWorkerBaseUrl(); if (!wBase || !linkRec || !linkRec.id || !linkRec.editToken) return { ok: false, reason: 'NO_CONFIG' };
    try {
      var resp = await fetch(wBase + '/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: linkRec.id, editToken: linkRec.editToken, payload: payloadObj }) });
      if (resp.ok) { savePublishedLink({ id: linkRec.id, editToken: linkRec.editToken, url: linkRec.url, title: payloadObj.t || linkRec.title || '', updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') }); return { ok: true, url: linkRec.url }; }
      return { ok: false, status: resp.status };
    } catch (_) { return { ok: false, reason: 'NETWORK' }; }
  }
  function renderFinalUrlBox(linkArea, finalUrl, usedMode, statusNoteHtml, lenWarn) {
    if (!linkArea) return;
    linkArea.innerHTML = '<div class="portal-url-box"><input type="text" id="portalGeneratedUrl" readonly value="' + esc(finalUrl) + '"></div><div class="btn-row" style="margin-top:10px;"><button type="button" id="copyPortalUrlBtn" style="background:#0f766e;color:#fff;">' + esc(tr('📋 نسخ الرابط للطلاب', '📋 Copy Student Link')) + '</button><a class="about-link-btn" href="' + esc(finalUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(tr('👁️ معاينة صفحة الطالب ↗', '👁️ Preview Student Portal ↗')) + '</a></div><div id="portalCopyStatus" class="muted" style="margin-top:8px;font-size:13px;">' + statusNoteHtml + '</div>' + (lenWarn || '');
    var copyBtn = document.getElementById('copyPortalUrlBtn'), urlInp = document.getElementById('portalGeneratedUrl'), statusEl = document.getElementById('portalCopyStatus');
    if (copyBtn && urlInp) copyBtn.onclick = function () {
      urlInp.select(); urlInp.setSelectionRange(0, urlInp.value.length);
      function showCopyMsg(ok) {
        if (!statusEl) return;
        statusEl.innerHTML = ok
          ? '<span class="success">' + esc(tr('✓ تم نسخ رابط بوابة الطلاب بنجاح! يمكنك لصقه مباشرة في جروب الدفعة.', '✓ Student portal link copied! Paste it directly in the student group.')) + '</span>'
          : '<span class="warning">' + esc(tr('⚠️ تعذر النسخ التلقائي — الرابط محدد أعلاه، اضغط Ctrl+C لنسخه يدويًا.', '⚠️ Automatic copy failed — the link is selected above; press Ctrl+C to copy manually.')) + '</span>';
      }
      function legacyCopy() {
        var ok = false;
        try { ok = !!document.execCommand('copy'); } catch (_) { ok = false; }
        showCopyMsg(ok);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(urlInp.value).then(function () { showCopyMsg(true); }).catch(legacyCopy);
      else legacyCopy();
    };
  }
  async function publishNewAndRender(schedule, registrations, examRequired, nonStudyHolidays, titleLabel, linkArea) {
    var built = buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleLabel);
    if (!built.courseCount || !built.studentCount) { if (linkArea) linkArea.innerHTML = '<p class="danger">' + esc(tr('لا توجد مواد مجدولة أو تسجيلات طلاب كافية.', 'No scheduled courses or registrations available.')) + '</p>'; return; }
    if (linkArea) linkArea.innerHTML = '<p class="muted">' + esc(tr('⏳ جاري تجهيز وضغط رابط بوابة الطلاب...', '⏳ Preparing & compressing student portal link...')) + '</p>';
    var pubRes = await publishToCloudflareIfConfigured(built.payload), finalUrl = pubRes ? pubRes.url : (getPortalBaseUrl() + await compressJsonToFragment(built.payload)), usedMode = pubRes ? 'short' : 'compressed';
    var lenWarn = (!pubRes && finalUrl.length > 8000) ? '<div class="info-note" style="margin-top:8px;">⚠️ ' + esc(tr('عدد الطلاب كبير نسبيًا مما جعل الرابط طويلًا (' + finalUrl.length.toLocaleString() + ' حرفًا). يعمل الرابط مباشرة في المتصفحات وتليجرام وواتساب.', 'Large cohort produced a long URL (' + finalUrl.length.toLocaleString() + ' chars).')) + '</div>' : '';
    var noteHtml = esc(usedMode === 'short' ? tr('تم النشر برابط قصير تلقائيًا (محفوظ على جهازك لإمكانية تحديث نفس الرابط لاحقًا دون تغييره حتى لو مسحت الجلسة).', 'Published with a short link (saved locally for in-place updates).') : tr('الرابط مضغوط ويعمل مباشرة بدون سيرفر أو حسابات (' + finalUrl.length.toLocaleString() + ' حرفًا) — بالأكواد فقط بدون أسماء أو نقاط ضغط.', 'Self-contained compressed link (' + finalUrl.length.toLocaleString() + ' chars) — IDs & dates only.'));
    renderFinalUrlBox(linkArea, finalUrl, usedMode, noteHtml, lenWarn);
  }
  async function openPortalShareModal(schedule, registrations, examRequired, nonStudyHolidays, titleLabel) {
    var modal = document.getElementById('portalShareModal'), body = document.getElementById('portalShareBody'), titleEl = document.getElementById('portalShareTitle'); if (!modal || !body) return;
    if (titleEl) titleEl.textContent = tr('🎓 رابط بوابة الطلاب', '🎓 Student Portal Link'); modal.classList.remove('hidden');
    var builtPreview = buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleLabel);
    if (!builtPreview.courseCount || !builtPreview.studentCount) { body.innerHTML = '<p class="danger">' + esc(tr('لا توجد مواد مجدولة أو تسجيلات طلاب كافية لإنشاء بوابة الطلاب.', 'No scheduled courses or student registrations available.')) + '</p>'; return; }
    var initTitle = String(titleLabel || tr('جدول الامتحانات', 'Exam Schedule')).slice(0, 120), savedLinks = getWorkerBaseUrl() ? loadPublishedLinks() : [], updateBoxHtml = '';
    if (savedLinks.length) {
      var optsHtml = savedLinks.map(function (l, idx) { return '<option value="' + idx + '">' + esc((l.title || tr('رابط منشور', 'Published link')) + ' (?id=' + l.id + ')') + '</option>'; }).join('');
      updateBoxHtml = '<div class="sub-box" style="margin:10px 0;padding:12px;"><div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">🔄 ' + esc(tr('تحديث رابط منشور سابقًا (بنفس اللينك دون إرسال رابط جديد للطلاب)', 'Update an Existing Published Link (keep the exact same URL)')) + '</div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;"><select id="portalExistingLinkSel" style="flex:1 1 220px;min-height:38px;padding:6px 10px;">' + optsHtml + '</select><button type="button" id="portalUpdateExistingBtn" style="background:#0369a1;color:#fff;padding:8px 14px;min-height:38px;">' + esc(tr('🔄 تحديث نفس الرابط', '🔄 Update Same Link')) + '</button></div><small class="field-hint" style="margin-top:5px;">' + esc(tr('يستبدل الجدول والعنوان على نفس الرابط في Cloudflare دون استهلاك مساحة إضافية. (يتطلب نشر نسخة v3.6.8 من ملف cloudflare/student_portal_worker.js).', 'Replaces the schedule & title at the exact same Cloudflare URL. (Requires deploying v3.6.8 of cloudflare/student_portal_worker.js).')) + '</small></div>';
    }
    body.innerHTML = '<div class="portal-share-meta"><span class="badge badge-green">✓ ' + esc(tr(builtPreview.studentCount + ' طالبًا', builtPreview.studentCount + ' students')) + '</span> <span class="badge badge-blue">' + esc(tr(builtPreview.courseCount + ' مادة', builtPreview.courseCount + ' courses')) + '</span> <span class="badge badge-green">🔒 ' + esc(tr('بدون أسماء · بدون نقاط ضرر', 'No names · No penalty scores')) + '</span></div><div class="portal-title-edit" style="margin:12px 0 8px;"><label style="display:block;font-weight:700;font-size:13.5px;margin-bottom:5px;" for="portalCustomTitleInput">' + esc(tr('✏️ عنوان الجدول الذي سيظهر للطلاب:', '✏️ Schedule Title Shown to Students:')) + '</label><div style="display:flex;gap:8px;flex-wrap:wrap;"><input type="text" id="portalCustomTitleInput" maxlength="120" value="' + esc(initTitle) + '" placeholder="' + esc(tr('مثال: جدول امتحانات الفصل الأول 2026/2027', 'e.g., Fall 2026/2027 Final Exam Schedule')) + '" style="flex:1 1 240px;"><button type="button" id="portalNewLinkBtn" class="btn-subtle">' + esc(tr('✨ إنشاء رابط جديد', '✨ Create New Link')) + '</button></div></div>' + updateBoxHtml + '<div id="portalLinkArea"></div>';
    var titleInp = document.getElementById('portalCustomTitleInput'), newBtn = document.getElementById('portalNewLinkBtn'), updExBtn = document.getElementById('portalUpdateExistingBtn'), exSel = document.getElementById('portalExistingLinkSel'), linkArea = document.getElementById('portalLinkArea');
    if (newBtn && titleInp) newBtn.onclick = function () { publishNewAndRender(schedule, registrations, examRequired, nonStudyHolidays, titleInp.value.trim() || initTitle, linkArea); };
    if (updExBtn && exSel && titleInp) updExBtn.onclick = async function () {
      var rec = savedLinks[Number(exSel.value)]; if (!rec) return;
      var built = buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleInp.value.trim() || initTitle);
      if (linkArea) linkArea.innerHTML = '<p class="muted">' + esc(tr('⏳ جاري تحديث الرابط المنشور...', '⏳ Updating published link...')) + '</p>';
      var res = await updateCloudflareLink(rec, built.payload);
      if (res.ok) renderFinalUrlBox(linkArea, res.url, 'short', '<span class="success">' + esc(tr('✓ تم تحديث نفس الرابط بنجاح! بمجرد تحديث الطلاب للصفحة سيظهر لهم الجدول الجديد فورًا.', '✓ Existing link updated!')) + '</span>', '');
      else if (linkArea) linkArea.innerHTML = '<div class="notice">⚠️ ' + esc(tr('تعذر تحديث الرابط السابق (تأكد من نشر cloudflare/student_portal_worker.js). يمكنك الضغط على «✨ إنشاء رابط جديد».', 'Could not update the existing link. Click "✨ Create New Link" instead.')) + '</div>';
    };
    if (savedLinks.length) renderFinalUrlBox(linkArea, savedLinks[0].url, 'short', esc(tr('آخر رابط منشور محفوظ أعلاه — اضغط «🔄 تحديث نفس الرابط» أو «✨ إنشاء رابط جديد».', 'Last published link shown above — click "🔄 Update Same Link" or "✨ Create New Link".')), '');
    else await publishNewAndRender(schedule, registrations, examRequired, nonStudyHolidays, initTitle, linkArea);
  }
  function initPortalShareModal() { var modal = document.getElementById('portalShareModal'), closeBtn = document.getElementById('closePortalShareModal'); if (closeBtn && modal) closeBtn.addEventListener('click', function () { modal.classList.add('hidden'); }); if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) modal.classList.add('hidden'); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPortalShareModal); else initPortalShareModal();
  global.PortalShare = { open: openPortalShareModal, buildPortalPayload: buildPortalPayload };
})(typeof window !== 'undefined' ? window : this);
