# المُجدول | Smart Scheduler (v3.6.8 — Static Browser Edition)

منصة ذكية لتحليل وتقييم وإنشاء جداول الامتحانات الجامعية — تعمل **بالكامل داخل المتصفح** (بدون سيرفر، بدون تثبيت Python) عبر Web Workers، مع تطابق رياضي كامل بين محرك البحث وشاشة التقييم.

## أبرز مزايا الإصدار 3.6.8
- **تطابق التقييم 100% (Evaluation Parity):** دالة الهدف داخل المحرك مطابقة تمامًا لـ `Core.evaluateSchedule()` عبر جميع الخيارات (`hard/soft/off`، عدالة التوزيع، مجموعات نفس اليوم `Titanium Links`، التعديلات اليدوية، والإجازات غير المحتسبة للمذاكرة).
- **نموذج حالات دقيق (State Model):** فصل واضح بين حالة الجدول (`OPTIMAL_OBJECTIVE`, `FEASIBLE`, `FEASIBLE_WITH_HARD_VIOLATION`, `UNKNOWN`, `INFEASIBLE`)، وحالة الفترة (`FIXED_RANGE`, `HEURISTIC_MIN_SPAN`, `PROVEN_MIN_SPAN`)، وسبب التوقف.
- **إنتاج 1 إلى 4 جداول بديلة فعلية:** بحث متعدد البذور مع قياس التشابه ومنع التكرار.
- **تعديل يدوي متكامل:** سحب وإفلات، نقل يوم كامل، وتبديل يومين كاملين، مع تراجع/إعادة (`Undo/Redo`) وتحقق فوري من القيود.
- **اختبارات وBenchmark قابلة للتكرار:** عبر Node.js في مجلدي `tests/` و`benchmarks/`.

## النشر المجاني على GitHub Pages
1. أنشئ مستودعًا (Repository) عامًا على GitHub.
2. ارفع الملفات والمجلدات (`index.html`, `student.html`, `style.css`, `js/`).
3. من **Settings → Pages** اختر `main` و`/ (root)` ثم **Save**.

## تشغيل الاختبارات والـ Benchmark محليًا (Node.js)
```bash
node tests/parity_tests.js
node tests/importer_tests.js
node benchmarks/run_bench.js --seconds 10
```

## التوافق
يعمل التطبيق على المتصفحات الحديثة التي تدعم Web Workers وES6 (Chrome / Edge / Firefox / Safari)، كما تتطلب الروابط المضغوطة لبوابة الطلاب (`#z=`) دعم `DecompressionStream`.

## الاعتماد على الإنترنت (Excel / SheetJS)
- يعمل محرك الجدولة وتقييم الجداول محليًا بالكامل داخل المتصفح دون الحاجة لأي خادم.
- يعتمد استيراد وتصدير ملفات Excel (`.xlsx`) على مكتبة **SheetJS** المحمّلة عبر `jsDelivr CDN`؛ لذا يتطلب التعامل مع ملفات Excel اتصالًا بالإنترنت عند فتح الصفحة.
