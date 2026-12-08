// Smart Scheduler (المُجدول) — Site & Developer Configuration
// لتعديل روابط LinkedIn أو GitHub أو Cloudflare لاحقًا بدون لمس أي كود آخر:
// الصق الرابط داخل علامتي التنصيص واضغط Commit على GitHub، وسيعمل تلقائيًا في الموقع وبوابة الطلاب.
(function (global) {
  'use strict';
  global.SITE_CONFIG = {
    version: '3.6.8',
    launchDateAr: 'نوفمبر 2026', launchDateEn: 'November 2026',
    developerNameAr: 'المهندس عبدالهادي إبراهيم محروس', developerNameEn: 'Eng. Abdelhady Ibrahim Mahrous',
    developerLinkedIn: '',       // ضع رابط LinkedIn الخاص بك (م. عبدالهادي) هنا عند إنشائه
    developerGitHub: '',         // اتركه فارغًا لإخفاء زر GitHub، أو ضع رابط المستودع لإظهاره
    studentPortalWorkerUrl: 'https://almojadwel-portal.eng-abdelhady-mahrous.workers.dev',
    turnstileSiteKey: '',        // اختياري: مفتاح موقع Cloudflare Turnstile الصامت (عند تفعيل TURNSTILE_SECRET_KEY في الـ Worker)
    originalAuthorAr: 'المهندس عبدالله إبراهيم محروس', originalAuthorEn: 'Eng. Abdullah Ibrahim Mahrous',
    originalAuthorLinkedIn: 'https://www.linkedin.com/in/abdullah-ibrahim-a4994424b',  // ضع رابط LinkedIn الخاص بـ م. عبدالله هنا لتحويل اسمه إلى رابط تلقائيًا
    originalProjectNameAr: 'مجدول الامتحانات الذكي', originalProjectNameEn: 'Automated AI Exam Scheduler',
    originalProjectDateAr: 'يناير – أبريل 2026', originalProjectDateEn: 'Jan – Apr 2026',
    originalProjectUrl: 'https://abdullah-schedular-project.netlify.app/'
  };
})(typeof window !== 'undefined' ? window : this);
