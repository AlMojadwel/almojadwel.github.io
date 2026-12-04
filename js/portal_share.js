// Smart Scheduler (المُجدول) — Privacy-First Student Portal Link Builder
(function (global) {
  'use strict';

  function isEn() {
    return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en');
  }
  function tr(ar, en) { return isEn() ? en : ar; }
  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function bytesToBase64Url(bytes) {
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function compressJsonToFragment(obj) {
    var jsonStr = JSON.stringify(obj);
    var rawBytes = new TextEncoder().encode(jsonStr);
    if (typeof CompressionStream !== 'undefined') {
      try {
        var cs = new CompressionStream('deflate-raw');
        var writer = cs.writable.getWriter();
        writer.write(rawBytes);
        writer.close();
        var buf = await new Response(cs.readable).arrayBuffer();
        return '#z=' + bytesToBase64Url(new Uint8Array(buf));
      } catch (_) {
        // Fallback to raw base64url if browser stream fails
      }
    }
    return '#j=' + bytesToBase64Url(rawBytes);
  }

  // Build minimal, privacy-safe payload: ONLY Student IDs -> Course indices, Course names, Dates/Periods, Non-study holidays.
  // ZERO student names, ZERO penalty scores, ZERO administrative weights.
  function buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleLabel) {
    var courses = [];
    var courseIdx = {};
    var slots = [];
    Object.keys(schedule || {}).sort().forEach(function (c) {
      if (examRequired && examRequired[c] === false) return;
      var slotVal = String(schedule[c] || '').trim();
      if (!slotVal) return;
      courseIdx[c] = courses.length;
      courses.push(c);
      slots.push(slotVal);
    });

    var enroll = {};
    var studentCount = 0;
    Object.keys(registrations || {}).forEach(function (sid) {
      var list = registrations[sid] || [];
      var idxs = [];
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var c = String(list[i] || '').trim();
        var ci = courseIdx[c];
        if (ci !== undefined && !seen[ci]) {
          seen[ci] = true;
          idxs.push(ci);
        }
      }
      if (idxs.length) {
        idxs.sort(function (a, b) { return a - b; });
        enroll[String(sid).trim()] = idxs;
        studentCount++;
      }
    });

    return {
      payload: {
        v: 1,
        t: String(titleLabel || tr('جدول الامتحانات', 'Exam Schedule')).slice(0, 120),
        n: Array.from(new Set((nonStudyHolidays || []).filter(Boolean))).sort(),
        c: courses,
        s: slots,
        e: enroll
      },
      studentCount: studentCount,
      courseCount: courses.length
    };
  }

  function getPortalBaseUrl() {
    try {
      return new URL('student.html', global.location.href).href;
    } catch (_) {
      return 'student.html';
    }
  }

  async function publishToCloudflareIfConfigured(payloadObj) {
    var cfg = global.SITE_CONFIG || {};
    var workerUrl = String(cfg.studentPortalWorkerUrl || '').trim();
    if (!workerUrl) return null;
    if (!/^https?:\/\//i.test(workerUrl)) workerUrl = 'https://' + workerUrl;
    try {
      var resp = await fetch(workerUrl.replace(/\/+$/, '') + '/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadObj)
      });
      if (!resp.ok) return null;
      var data = await resp.json();
      if (data && data.id) {
        return getPortalBaseUrl() + '?id=' + encodeURIComponent(data.id);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  async function openPortalShareModal(schedule, registrations, examRequired, nonStudyHolidays, titleLabel) {
    var modal = document.getElementById('portalShareModal');
    var body = document.getElementById('portalShareBody');
    var titleEl = document.getElementById('portalShareTitle');
    if (!modal || !body) return;

    if (titleEl) titleEl.textContent = tr('🎓 رابط بوابة الطلاب', '🎓 Student Portal Link');
    body.innerHTML = '<p class="muted">' + esc(tr('⏳ جاري تجهيز وضغط رابط بوابة الطلاب...', '⏳ Preparing & compressing student portal link...')) + '</p>';
    modal.classList.remove('hidden');

    var built = buildPortalPayload(schedule, registrations, examRequired, nonStudyHolidays, titleLabel);
    if (!built.courseCount || !built.studentCount) {
      body.innerHTML = '<p class="danger">' + esc(tr('لا توجد مواد مجدولة أو تسجيلات طلاب كافية لإنشاء بوابة الطلاب.', 'No scheduled courses or student registrations available to generate the portal link.')) + '</p>';
      return;
    }

    var shortUrl = await publishToCloudflareIfConfigured(built.payload);
    var finalUrl = shortUrl;
    var usedMode = shortUrl ? 'short' : 'compressed';
    if (!finalUrl) {
      var frag = await compressJsonToFragment(built.payload);
      finalUrl = getPortalBaseUrl() + frag;
    }

    var lenWarn = (!shortUrl && finalUrl.length > 8000)
      ? '<div class="info-note" style="margin-top:8px;">⚠️ ' + esc(tr('عدد الطلاب كبير نسبيًا مما جعل الرابط طويلًا (' + finalUrl.length.toLocaleString() + ' حرفًا). يعمل الرابط مباشرة في المتصفحات وتليجرام وواتساب، ويمكنك تقصيره عبر أي خدمة تقصير روابط أو ربط Cloudflare Worker لاحقًا.', 'Large cohort produced a long URL (' + finalUrl.length.toLocaleString() + ' chars). It works directly in browsers, Telegram, and WhatsApp; you may shorten it or connect an optional Cloudflare Worker later.')) + '</div>'
      : '';

    body.innerHTML =
      '<div class="portal-share-meta">' +
        '<span class="badge badge-green">✓ ' + esc(tr(built.studentCount + ' طالبًا', built.studentCount + ' students')) + '</span> ' +
        '<span class="badge badge-blue">' + esc(tr(built.courseCount + ' مادة', built.courseCount + ' courses')) + '</span> ' +
        '<span class="badge badge-green">🔒 ' + esc(tr('بدون أسماء · بدون نقاط ضرر', 'No names · No penalty scores')) + '</span>' +
      '</div>' +
      '<p style="margin:10px 0 8px;line-height:1.8;">' + esc(tr(
        'انسخ الرابط التالي وأرسله للطلاب. كل ما يحتاجه الطالب هو فتح الرابط وكتابة كوده فقط ليظهر له جدوله الشخصي وأيام المذاكرة قبل كل مادة.',
        'Copy and share the link below. Each student only needs to enter their Student ID to view their personal exam timetable and study days.'
      )) + '</p>' +
      '<div class="portal-url-box">' +
        '<input type="text" id="portalGeneratedUrl" readonly value="' + esc(finalUrl) + '">' +
      '</div>' +
      '<div class="btn-row" style="margin-top:10px;">' +
        '<button type="button" id="copyPortalUrlBtn" style="background:#0f766e;color:#fff;">' + esc(tr('📋 نسخ الرابط للطلاب', '📋 Copy Student Link')) + '</button>' +
        '<a class="about-link-btn" href="' + esc(finalUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(tr('👁️ معاينة صفحة الطالب ↗', '👁️ Preview Student Portal ↗')) + '</a>' +
      '</div>' +
      '<div id="portalCopyStatus" class="muted" style="margin-top:8px;font-size:13px;">' +
        esc(usedMode === 'short'
          ? tr('تم النشر برابط قصير تلقائيًا.', 'Published with short link.')
          : tr('الرابط مضغوط ويعمل مباشرة بدون سيرفر أو حسابات (' + finalUrl.length.toLocaleString() + ' حرفًا) — يحتوي على جداول الدفعة بالأكواد فقط بدون أسماء أو نقاط ضغط.', 'Self-contained compressed link — zero server or accounts (' + finalUrl.length.toLocaleString() + ' chars). Contains cohort schedules by student ID only (no names or pressure scores).')) +
      '</div>' +
      lenWarn;

    var copyBtn = document.getElementById('copyPortalUrlBtn');
    var urlInp = document.getElementById('portalGeneratedUrl');
    var statusEl = document.getElementById('portalCopyStatus');
    if (copyBtn && urlInp) {
      copyBtn.onclick = function () {
        urlInp.select();
        urlInp.setSelectionRange(0, urlInp.value.length);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(urlInp.value).then(function () {
            if (statusEl) statusEl.innerHTML = '<span class="success">' + esc(tr('✓ تم نسخ رابط بوابة الطلاب بنجاح! يمكنك لصقه مباشرة في جروب الدفعة.', '✓ Student portal link copied! Paste it directly in the student group.')) + '</span>';
          }).catch(function () {
            document.execCommand('copy');
            if (statusEl) statusEl.innerHTML = '<span class="success">' + esc(tr('✓ تم نسخ الرابط.', '✓ Link copied.')) + '</span>';
          });
        } else {
          document.execCommand('copy');
          if (statusEl) statusEl.innerHTML = '<span class="success">' + esc(tr('✓ تم نسخ الرابط.', '✓ Link copied.')) + '</span>';
        }
      };
    }
  }

  function initPortalShareModal() {
    var modal = document.getElementById('portalShareModal');
    var closeBtn = document.getElementById('closePortalShareModal');
    if (closeBtn && modal) {
      closeBtn.addEventListener('click', function () { modal.classList.add('hidden'); });
    }
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) modal.classList.add('hidden');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPortalShareModal);
  } else {
    initPortalShareModal();
  }

  global.PortalShare = {
    open: openPortalShareModal,
    buildPortalPayload: buildPortalPayload
  };
})(typeof window !== 'undefined' ? window : this);
