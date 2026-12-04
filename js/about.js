// Smart Scheduler (المُجدول) — About Modal Module
(function (global) {
  'use strict';

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function getLang() {
    return (document.documentElement && document.documentElement.lang === 'en') ? 'en' : 'ar';
  }

  function renderAboutContent() {
    var body = document.getElementById('aboutModalBody');
    var title = document.getElementById('aboutModalTitle');
    if (!body) return;
    var cfg = global.SITE_CONFIG || {};
    var isEn = getLang() === 'en';
    var ver = cfg.version || '3.3.0';
    var origUrl = cfg.originalProjectUrl || 'https://abdullah-schedular-project.netlify.app/';
    var ghUrl = (cfg.developerGitHub || '').trim();
    var liUrl = (cfg.developerLinkedIn || '').trim();

    if (title) {
      title.textContent = isEn ? 'ℹ️ About Smart Scheduler' : 'ℹ️ عن منصة المُجدول';
    }

    var linksHtml = '';
    if (ghUrl) {
      linksHtml += '<a class="about-link-btn" href="' + esc(ghUrl) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>';
    }
    if (liUrl) {
      linksHtml += '<a class="about-link-btn about-link-li" href="' + esc(liUrl) + '" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>';
    }

    if (!isEn) {
      body.innerHTML =
        '<div class="about-section">' +
          '<h4>عن منصة «المُجدول» <span class="ver-pill" style="font-size:11px;">' + esc(ver) + '</span></h4>' +
          '<p>منصة ويب ذكية ومجانية بالكامل لإعداد وتقييم ومقارنة جداول الامتحانات الجامعية (خاصة بنظام الساعات المعتمدة)، تعمل محليًا داخل المتصفح دون الحاجة لأي خادم خارجي، وتجمع بين محرك بحث هجين متقدم ومحرر تفاعلي يدعم السحب والإفلات، ونظام الفترتين، وتحليل عدالة التوزيع والضغط على الطلاب.</p>' +
        '</div>' +
        '<div class="about-section about-dev-card">' +
          '<h4>المطوّر وتاريخ الإطلاق</h4>' +
          '<p>إعداد وتطوير: <b>' + esc(cfg.developerNameAr || 'المهندس عبدالهادي إبراهيم محروس') + '</b></p>' +
          '<p class="muted" style="margin:4px 0 0;font-size:13px;">أُطلقت المنصة في ' + esc(cfg.launchDateAr || 'نوفمبر 2026') + ' · الإصدار الحالي: <b>' + esc(ver) + '</b></p>' +
          (linksHtml ? '<div class="about-links">' + linksHtml + '</div>' : '') +
        '</div>' +
        '<div class="about-section">' +
          '<h4>أصل الفكرة وامتداد المشروع</h4>' +
          '<p>جاءت هذه المنصة امتدادًا وتطويرًا للمشروع الرائد <a href="' + esc(origUrl) + '" target="_blank" rel="noopener noreferrer" class="about-ext-link"><b>' + esc(cfg.originalProjectNameAr || 'مجدول الامتحانات الذكي') + '</b> ↗</a> الذي صمّمه وطوّره <b>' + esc(cfg.originalAuthorAr || 'المهندس عبدالله إبراهيم محروس') + '</b> (' + esc(cfg.originalProjectDateAr || 'يناير – أبريل 2026') + ')، والذي وضع حجر الأساس لمعالجة مشكلة تعارض الامتحانات الجامعية من خلال:</p>' +
          '<ul class="about-list">' +
            '<li>بناء محرك بلغة بايثون لحل مسائل استيفاء القيود باستخدام خوارزميات البحث بالتراجع واستدلالات العنقود الأعظم للقضاء على تعارضات الجداول.</li>' +
            '<li>تطوير واجهة مكتبية متعددة الخيوط تتضمن مصفوفة تعارضات تفاعلية ثنائية الأبعاد وإعدادات مرنة للمعاملات للاستخدام الإداري.</li>' +
          '</ul>' +
        '</div>';
    } else {
      body.innerHTML =
        '<div class="about-section">' +
          '<h4>About Smart Scheduler (Al-Mojadwel) <span class="ver-pill" style="font-size:11px;">' + esc(ver) + '</span></h4>' +
          '<p>A fully client-side web platform for generating, evaluating, and comparing university exam timetables—tailored for credit-hour systems. It combines a hybrid optimization engine (DSATUR, Tabu Search, Kempe Chain, ALNS, and Path Relinking) with an interactive drag-and-drop editor, two-period scheduling, and student workload fairness analytics.</p>' +
        '</div>' +
        '<div class="about-section about-dev-card">' +
          '<h4>Developer &amp; Release History</h4>' +
          '<p>Developed by: <b>' + esc(cfg.developerNameEn || 'Eng. Abdelhady Ibrahim Mahrous') + '</b></p>' +
          '<p class="muted" style="margin:4px 0 0;font-size:13px;">Launched: ' + esc(cfg.launchDateEn || 'November 2026') + ' · Current Version: <b>' + esc(ver) + '</b></p>' +
          (linksHtml ? '<div class="about-links">' + linksHtml + '</div>' : '') +
        '</div>' +
        '<div class="about-section">' +
          '<h4>Origin &amp; Project Lineage</h4>' +
          '<p>This platform builds upon and extends the pioneering <a href="' + esc(origUrl) + '" target="_blank" rel="noopener noreferrer" class="about-ext-link"><b>' + esc(cfg.originalProjectNameEn || 'Automated AI Exam Scheduler') + '</b> ↗</a> (' + esc(cfg.originalProjectDateEn || 'Jan – Apr 2026') + ') engineered by <b>' + esc(cfg.originalAuthorEn || 'Eng. Abdullah Ibrahim Mahrous') + '</b>, which laid the foundation for eliminating exam scheduling conflicts through:</p>' +
          '<ul class="about-list">' +
            '<li>A Python-based Constraint Satisfaction Problem (CSP) solver utilizing backtracking and max-clique heuristics to eliminate exam conflicts.</li>' +
            '<li>A multi-threaded Tkinter GUI featuring an interactive 2D conflict matrix and configurable parameter thresholds for administrative use.</li>' +
          '</ul>' +
        '</div>';
    }
  }

  function openAboutModal() {
    var modal = document.getElementById('aboutModal');
    if (!modal) return;
    renderAboutContent();
    modal.classList.remove('hidden');
  }

  function initAboutModal() {
    var btn = document.getElementById('aboutBtn');
    var modal = document.getElementById('aboutModal');
    var closeBtn = document.getElementById('closeAboutModal');
    if (btn) btn.addEventListener('click', openAboutModal);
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
    document.addEventListener('DOMContentLoaded', initAboutModal);
  } else {
    initAboutModal();
  }

  global.AboutModal = {
    render: renderAboutContent,
    open: openAboutModal
  };
})(typeof window !== 'undefined' ? window : this);
