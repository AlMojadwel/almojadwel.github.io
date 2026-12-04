// Smart Scheduler (المُجدول) — Site & Developer Configuration
// لتحديث رابط LinkedIn أو رابط Cloudflare Worker لبوابة الطلاب مستقبلًا دون تعديل أي كود آخر:
// ضع الرابط داخل علامتي التنصيص واضغط Commit على GitHub، وسيعمل تلقائيًا.
(function (global) {
  'use strict';
  global.SITE_CONFIG = {
    version: '3.5.12',
    launchDateAr: 'نوفمبر 2026',
    launchDateEn: 'November 2026',
    developerNameAr: 'المهندس عبدالهادي إبراهيم محروس',
    developerNameEn: 'Eng. Abdelhady Ibrahim Mahrous',
    developerGitHub: 'https://github.com/engabdelhadymahrous',
    developerLinkedIn: '', // ضع رابط LinkedIn هنا لاحقًا (مثال: 'https://linkedin.com/in/your-profile')
    studentPortalWorkerUrl: 'https://almojadwel-portal.eng-abdelhady-mahrous.workers.dev', // اختياري: رابط Cloudflare Worker للروابط القصيرة (إن تُرك فارغًا يعمل الرابط المضغوط المباشر تلقائيًا)
    originalAuthorAr: 'المهندس عبدالله إبراهيم محروس',
    originalAuthorEn: 'Eng. Abdullah Ibrahim Mahrous',
    originalProjectNameAr: 'مجدول الامتحانات الذكي',
    originalProjectNameEn: 'Automated AI Exam Scheduler',
    originalProjectDateAr: 'يناير – أبريل 2026',
    originalProjectDateEn: 'Jan – Apr 2026',
    originalProjectUrl: 'https://abdullah-schedular-project.netlify.app/'
  };
})(typeof window !== 'undefined' ? window : this);
