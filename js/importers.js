(function (global) {
  'use strict';
  function trImp(ar, en) {
    return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en') ? en : ar;
  }

  var ALIASES = {
    student: ['student_id', 'student', 'student code', 'code', 'كود الطالب', 'الكود', 'رقم الطالب', 'الرقم القومي'],
    student_name: ['student_name', 'student name', 'name', 'full_name', 'full name', 'الاسم', 'اسم الطالب', 'الاسم بالكامل'],
    course: ['course', 'course_name', 'subject', 'subject_name', 'المقرر', 'اسم المقرر', 'المادة', 'اسم المادة'],
    course_code: ['course_code', 'subject_code', 'كود المقرر', 'كود المادة'],
    level: ['level', 'student_level', 'المستوى', 'الفرقة'],
    exam_date: ['date', 'exam_date', 'التاريخ', 'تاريخ الامتحان'],
    start_time: ['start', 'start_time', 'from', 'من', 'وقت البداية'],
    end_time: ['end', 'end_time', 'to', 'إلى', 'وقت النهاية']
  };

  function norm(value) {
    return String(value || '').trim().toLowerCase().replace(/[\s_\-:/]+/g, ' ');
  }

  function parseCSVText(text) {
    var clean = text.replace(/^\uFEFF/, '');
    // Detect delimiter from first 5 lines
    var sampleLines = clean.split(/\r?\n/).slice(0, 5).join('\n');
    var delims = [',', ';', '\t', '|'];
    var bestDelim = ',', bestCount = -1;
    delims.forEach(function (d) {
      var cnt = sampleLines.split(d).length - 1;
      if (cnt > bestCount) { bestCount = cnt; bestDelim = d; }
    });

    var rows = [];
    var row = [];
    var cur = '';
    var inQ = false;
    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      if (inQ) {
        if (ch === '"' && clean[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') { inQ = false; }
        else { cur += ch; }
      } else {
        if (ch === '"') { inQ = true; }
        else if (ch === bestDelim) { row.push(cur.trim()); cur = ''; }
        else if (ch === '\r') { /* skip */ }
        else if (ch === '\n') {
          row.push(cur.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          cur = '';
        } else { cur += ch; }
      }
    }
    row.push(cur.trim());
    if (row.some(function (c) { return c !== ''; })) rows.push(row);
    return rows;
  }

  function getDirectRows(table) {
    var out = [];
    Array.prototype.slice.call(table.children).forEach(function (ch) {
      if (ch.tagName === 'TR') {
        out.push(ch);
      } else if (ch.tagName === 'TBODY' || ch.tagName === 'THEAD' || ch.tagName === 'TFOOT') {
        Array.prototype.slice.call(ch.children).forEach(function (tr) {
          if (tr.tagName === 'TR') out.push(tr);
        });
      }
    });
    return out;
  }

  function getDirectCells(tr) {
    return Array.prototype.slice.call(tr.children)
      .filter(function (el) { return el.tagName === 'TD' || el.tagName === 'TH'; })
      .map(function (c) { return (c.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); });
  }

  function parseHtmlTable(htmlText) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(htmlText, 'text/html');
    var allTables = Array.prototype.slice.call(doc.querySelectorAll('table'));
    if (!allTables.length) throw new Error(trImp('لم أجد جدول HTML داخل ملف XLS', 'No HTML table found inside the XLS file.'));

    // Leaf tables = tables that do not contain nested <table> elements
    var leafTables = allTables.filter(function (t) { return !t.querySelector('table'); });

    // 1) Detect Ibn Al-Haytham Student Exam Cards layout (each student has their own mini-table)
    var cardRows = [];
    leafTables.forEach(function (t) {
      var trs = getDirectRows(t);
      if (trs.length < 3) return;
      var r0 = getDirectCells(trs[0]);
      var r1 = getDirectCells(trs[1]);
      var r1Joined = r1.join(' ');
      if (r0.length === 1 && r1Joined.indexOf('المقرر') >= 0 && r1Joined.indexOf('التاريخ') >= 0) {
        var txt0 = r0[0];
        var mCode = txt0.match(/\b(\d{5,14})\b/);
        var sCode = mCode ? mCode[1] : txt0.slice(0, 30);
        var sName = mCode ? txt0.split(sCode)[0].trim() : txt0;
        var cDate = r1.findIndex(function (h) { return h.indexOf('التاريخ') >= 0; });
        var cCcode = r1.findIndex(function (h) { return h.indexOf('الكود') >= 0; });
        var cCourse = r1.findIndex(function (h) { return h.indexOf('المقرر') >= 0; });
        if (cDate < 0) cDate = 0;
        if (cCcode < 0) cCcode = 1;
        if (cCourse < 0) cCourse = 2;
        for (var i = 2; i < trs.length; i++) {
          var cells = getDirectCells(trs[i]);
          if (cells.length > cCourse && cells[cCourse]) {
            cardRows.push([
              sCode,
              sName,
              cCcode < cells.length ? cells[cCcode] : '',
              cells[cCourse],
              cDate < cells.length ? cells[cDate] : ''
            ]);
          }
        }
      }
    });
    if (cardRows.length > 0) {
      return [['كود الطالب', 'الاسم', 'كود المقرر', 'المقرر', 'التاريخ']].concat(cardRows);
    }

    // 2) Standard multi-page flat HTML tables (combine ALL leaf tables across all pages!)
    var rows = [];
    leafTables.forEach(function (t) {
      var trs = getDirectRows(t);
      trs.forEach(function (tr) {
        var cells = getDirectCells(tr);
        if (cells.length >= 2 && cells.some(Boolean)) {
          rows.push(cells);
        }
      });
    });
    return rows;
  }

  function extractStudentCardsFromRows(rows) {
    // Detects Ibn Al-Haytham Student Exam Cards exported to XLSX/CSV (1, 2, or N cards side-by-side)
    var headerHits = [];
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r] || [];
      for (var c = 0; c < row.length; c++) {
        var cell = String(row[c] || '').replace(/\u00a0/g, ' ').trim();
        if (cell === 'التاريخ') {
          // Verify 'المقرر' appears within the next 4 columns on the same row
          var hasCourseHdr = false;
          for (var k = 1; k <= 4 && c + k < row.length; k++) {
            if (String(row[c + k] || '').indexOf('المقرر') >= 0) { hasCourseHdr = true; break; }
          }
          if (hasCourseHdr) headerHits.push([r, c]);
        }
      }
    }
    if (headerHits.length < 2) return null;

    var cardRows = [];
    for (var h = 0; h < headerHits.length; h++) {
      var rIdx = headerHits[h][0];
      var cIdx = headerHits[h][1];
      var bannerRow = rows[rIdx - 1] || [];
      var sCell = String(bannerRow[cIdx] || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      if (!sCell) continue;
      var mCode = sCell.match(/\b(\d{5,14})\b/);
      var sCode = mCode ? mCode[1] : sCell.slice(0, 30);
      var sName = mCode ? sCell.split(sCode)[0].trim() : sCell;

      var hdrRow = rows[rIdx] || [];
      var blockEnd = Math.min(hdrRow.length, cIdx + 7);
      var offDate = 0, offCcode = 1, offCourse = 2;
      for (var k2 = 0; k2 < blockEnd - cIdx; k2++) {
        var hv = String(hdrRow[cIdx + k2] || '');
        if (hv.indexOf('التاريخ') >= 0) offDate = k2;
        else if (hv.indexOf('الكود') >= 0) offCcode = k2;
        else if (hv.indexOf('المقرر') >= 0) offCourse = k2;
      }

      for (var rr = rIdx + 1; rr < rows.length; rr++) {
        var curRow = rows[rr] || [];
        var vDate = (cIdx + offDate < curRow.length) ? String(curRow[cIdx + offDate] || '').replace(/\u00a0/g, ' ').trim() : '';
        var vCcode = (cIdx + offCcode < curRow.length) ? String(curRow[cIdx + offCcode] || '').replace(/\u00a0/g, ' ').trim() : '';
        var vCourse = (cIdx + offCourse < curRow.length) ? String(curRow[cIdx + offCourse] || '').replace(/\u00a0/g, ' ').trim() : '';
        if (!vCourse || vDate.indexOf('التاريخ') >= 0) break;
        if (/\b\d{5,14}\b/.test(vDate) && vDate.indexOf('/') < 0 && vDate.indexOf('-') < 0) break;
        cardRows.push([sCode, sName, vCcode, vCourse, vDate]);
      }
    }
    if (!cardRows.length) return null;
    return [['كود الطالب', 'الاسم', 'كود المقرر', 'المقرر', 'التاريخ']].concat(cardRows);
  }

  async function rowsFromFile(file, sheetName) {
    var name = file.name || 'upload.csv';
    var ext = (name.lastIndexOf('.') >= 0 ? name.slice(name.lastIndexOf('.')) : '').toLowerCase();

    if (ext === '.csv') {
      var txt = await file.text();
      return { rows: parseCSVText(txt), sheets: ['CSV'], format: '.csv' };
    }

    var buf = await file.arrayBuffer();
    var bytes = new Uint8Array(buf);

    // Check if .xls is actually an HTML table (Ibn Al-Haytham export)
    if (ext === '.xls') {
      var headDec = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 8192)).toLowerCase();
      var trimmed = headDec.replace(/^\ufeff/, '').trimStart();
      if (trimmed.startsWith('<') || headDec.indexOf('<table') >= 0) {
        var fullHtml = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        return { rows: parseHtmlTable(fullHtml), sheets: ['Sheet1'], format: '.xls' };
      }
    }

    if (ext === '.xlsx' || ext === '.xlsm' || ext === '.xls') {
      if (typeof global.XLSX === 'undefined') {
        throw new Error(trImp('مكتبة قراءة Excel (SheetJS) لم تتحمّل بعد. تأكد من اتصالك بالإنترنت أو احفظ الملف بصيغة CSV.', 'Excel library (SheetJS) has not loaded yet. Check your connection or save the file as CSV.'));
      }
      var wb = global.XLSX.read(bytes, { type: 'array', cellDates: false });
      var names = wb.SheetNames || [];
      if (!names.length) throw new Error(trImp('الملف لا يحتوي على أوراق عمل', 'The workbook contains no worksheets.'));
      var sel = (sheetName && names.indexOf(sheetName) >= 0) ? sheetName : names[0];
      var ws = wb.Sheets[sel];
      var rawRows = global.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      var cleanRows = rawRows.map(function (r) {
        return (r || []).map(function (c) {
          return String(c === null || c === undefined ? '' : c).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        });
      });
      var cardExtracted = extractStudentCardsFromRows(cleanRows);
      if (cardExtracted && cardExtracted.length > 1) {
        return { rows: cardExtracted, sheets: names, selectedSheet: sel, format: ext + ' (cards)' };
      }
      return { rows: cleanRows, sheets: names, selectedSheet: sel, format: ext };
    }

    throw new Error(trImp('الصيغ المدعومة: XLSX وXLS وCSV', 'Supported formats: XLSX, XLS, and CSV.'));
  }

  function guessHeader(rows) {
    var allAliasNorms = new Set();
    Object.keys(ALIASES).forEach(function (k) {
      ALIASES[k].forEach(function (a) { allAliasNorms.add(norm(a)); });
    });
    var bestI = 0, bestScore = -1;
    var limit = Math.min(30, rows.length);
    for (var i = 0; i < limit; i++) {
      var vals = new Set();
      (rows[i] || []).forEach(function (x) {
        var s = String(x || '').trim();
        if (s) vals.add(norm(s));
      });
      var score = 0;
      vals.forEach(function (v) { if (allAliasNorms.has(v)) score++; });
      if (score > bestScore) { bestI = i; bestScore = score; }
    }
    return bestI;
  }

  async function inspectUpload(file, sheetName) {
    var parsed = await rowsFromFile(file, sheetName);
    var rows = parsed.rows;
    if (!rows.length) throw new Error(trImp('الملف لا يحتوي على صفوف', 'The file contains no rows.'));
    var headerI = guessHeader(rows);
    var headers = (rows[headerI] || []).map(function (x, i) { return String(x || '').trim() || (trImp('عمود ', 'Column ') + (i + 1)); });
    var normalized = headers.map(norm);
    var mapping = {};
    Object.keys(ALIASES).forEach(function (field) {
      var targets = new Set(ALIASES[field].map(norm));
      for (var i = 0; i < normalized.length; i++) {
        if (targets.has(normalized[i])) { mapping[field] = i; break; }
      }
    });
    var preview = rows.slice(headerI + 1, headerI + 6);
    return {
      sheets: parsed.sheets,
      selected_sheet: parsed.selectedSheet || parsed.sheets[0],
      header_row: headerI,
      headers: headers,
      suggested_mapping: mapping,
      preview: preview,
      row_count: Math.max(0, rows.length - headerI - 1),
      format: parsed.format
    };
  }

  async function parseRegistrations(file, mapping, headerRow, sheetName) {
    var parsed = await rowsFromFile(file, sheetName);
    var rows = parsed.rows;
    if (mapping.student === undefined || mapping.course === undefined) {
      throw new Error(trImp('يجب تحديد عمود الطالب وعمود المادة على الأقل', 'At least Student ID and Course Name columns must be mapped.'));
    }
    headerRow = Number(headerRow) || 0;
    if (headerRow < 0 || headerRow >= rows.length) throw new Error(trImp('رقم صف العناوين غير صحيح', 'Invalid header row index.'));

    var studentAliases = new Set(ALIASES.student.map(norm));
    var courseAliases = new Set(ALIASES.course.map(norm));
    var registrations = {};
    var studentNames = {};
    var courseNames = {};
    var courseCodes = {};
    var levels = {};
    var coursesWithDates = new Set();
    var hasDateCol = mapping.exam_date !== undefined && mapping.exam_date !== null && mapping.exam_date !== '';
    var dupCount = 0;

    for (var r = headerRow + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var get = function (field) {
        var idx = mapping[field];
        return (idx !== undefined && idx !== null && idx < row.length) ? String(row[idx] || '').trim() : '';
      };
      var student = get('student');
      var course = get('course');
      if (!student || !course) continue;
      if (studentAliases.has(norm(student)) || courseAliases.has(norm(course))) continue;
      if (!registrations[student]) registrations[student] = [];
      if (registrations[student].indexOf(course) >= 0) {
        dupCount++;
      } else {
        registrations[student].push(course);
      }
      courseNames[course] = course;
      if (hasDateCol && get('exam_date')) coursesWithDates.add(course);
      var code = get('course_code');
      if (code) {
        if (courseCodes[course] && courseCodes[course] !== code) {
          throw new Error(trImp('اسم المادة ' + course + ' مرتبط بأكثر من كود؛ راجع ربط الأعمدة أو اختلاف أسماء المواد', 'Course "' + course + '" is linked to multiple course codes; check column mapping or naming.'));
        }
        courseCodes[course] = code;
      }
      var sName = get('student_name');
      if (sName && !studentNames[student]) studentNames[student] = sName;
      var lvl = get('level');
      if (lvl) levels[student] = lvl;
    }

    var allCourses = Object.keys(courseNames).sort();
    var coursesWithoutDates = (hasDateCol && coursesWithDates.size > 0)
      ? allCourses.filter(function (c) { return !coursesWithDates.has(c); })
      : [];
    var enrollCount = 0;
    Object.keys(registrations).forEach(function (s) { enrollCount += registrations[s].length; });

    var defReq = global.Core.defaultExamRequired(allCourses, coursesWithoutDates);
    var built = global.Core.buildConflicts(registrations, defReq);
    var regConflicts = built.pairs.map(function (p) {
      return { course_a: p[0], course_b: p[1], shared_students: built.counts[p[0] + '\u0000' + p[1]] || 0 };
    });

    // Extract existing exam dates (supports DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY) if present
    var extractedSchedule = {};
    var scheduleDateConflicts = [];
    if (hasDateCol && coursesWithDates.size > 0) {
      for (var r2 = headerRow + 1; r2 < rows.length; r2++) {
        var row2 = rows[r2] || [];
        var cIdx = mapping.course;
        var dIdx = mapping.exam_date;
        var cn = (cIdx !== undefined && cIdx < row2.length) ? String(row2[cIdx] || '').trim() : '';
        var rawD = (dIdx !== undefined && dIdx < row2.length) ? String(row2[dIdx] || '').trim() : '';
        if (!cn || !rawD || courseAliases.has(norm(cn))) continue;
        var isoD = null;
        var mIso = rawD.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
        var mDmy = rawD.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
        if (mIso) {
          isoD = mIso[1] + '-' + mIso[2].padStart(2, '0') + '-' + mIso[3].padStart(2, '0');
        } else if (mDmy) {
          isoD = mDmy[3] + '-' + mDmy[2].padStart(2, '0') + '-' + mDmy[1].padStart(2, '0');
        }
        if (isoD) {
          if (!extractedSchedule[cn]) {
            extractedSchedule[cn] = isoD;
          } else if (extractedSchedule[cn] !== isoD) {
            scheduleDateConflicts.push({ course: cn, existing: extractedSchedule[cn], other: isoD });
          }
        }
      }
    }

    return {
      registrations: registrations,
      student_names: studentNames,
      student_count: Object.keys(registrations).length,
      course_count: allCourses.length,
      enrollment_count: enrollCount,
      duplicate_rows_ignored: dupCount,
      courses: allCourses,
      course_codes: courseCodes,
      student_levels: levels,
      has_exam_date_column: hasDateCol && coursesWithDates.size > 0,
      courses_without_dates: coursesWithoutDates,
      default_exam_required: defReq,
      registration_conflicts: regConflicts,
      extracted_schedule: extractedSchedule,
      extracted_schedule_count: Object.keys(extractedSchedule).length,
      schedule_date_conflicts: scheduleDateConflicts
    };
  }

  function cleanCourseToken(token) {
    return String(token || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().replace(/\s*\(\s*\d+\s*(?:طالب|students?)?\s*\)\s*$/i, '').trim();
  }

  async function parseScheduleFile(file) {
    var parsed = await rowsFromFile(file, null);
    var rows = parsed.rows;
    if (!rows.length) throw new Error(trImp('الملف فارغ ولا يحتوي على بيانات', 'The file is empty.'));

    var dateRe = /^\d{4}-\d{2}-\d{2}(\|[12])?$/;
    var headerIdx = 0, dateCol = -1, courseCol = -1, parallelCol = -1, periodCol = -1;
    var limit = Math.min(15, rows.length);
    for (var i = 0; i < limit; i++) {
      var norms = (rows[i] || []).map(norm);
      var dC = norms.findIndex(function (h) { return h === 'date' || h === 'exam date' || h === 'التاريخ' || h === 'تاريخ الامتحان'; });
      var pC = norms.findIndex(function (h) { return h.indexOf('بالتوازي') >= 0 || h.indexOf('parallel') >= 0 || h.indexOf('المواد المجدولة') >= 0 || h.indexOf('scheduled courses') >= 0; });
      var cC = norms.findIndex(function (h) { return h === 'course' || h === 'course name' || h === 'subject' || h === 'subject name' || h === 'المقرر' || h === 'اسم المقرر' || h === 'المادة' || h === 'اسم المادة'; });
      var perC = norms.findIndex(function (h) { return h === 'period' || h === 'slot' || h === 'session' || h === 'الفترة' || h === 'فترة'; });
      if (dC >= 0 && (pC >= 0 || cC >= 0)) {
        headerIdx = i; dateCol = dC; parallelCol = pC; courseCol = cC; periodCol = perC;
        break;
      }
    }

    if (dateCol < 0 || (courseCol < 0 && parallelCol < 0)) {
      throw new Error(trImp('لم أتمكن من التعرف على أعمدة الجدول (التاريخ والمواد). تأكد من رفع ملف CSV أو Excel صادر من المنصة.', 'Could not detect schedule columns (Date & Courses). Make sure you upload a CSV/Excel exported from the platform.'));
    }

    var schedule = {};
    for (var r = headerIdx + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      if (dateCol >= row.length) continue;
      var dFull = String(row[dateCol] || '').trim();
      var dRaw = /^\d{4}-\d{2}-\d{2}\|[12]$/.test(dFull) ? dFull : dFull.slice(0, 10);
      if (!dateRe.test(dRaw)) continue;
      if (dRaw.indexOf('|') < 0 && periodCol >= 0 && periodCol < row.length) {
        var pTxt = String(row[periodCol] || '').trim().toLowerCase();
        if (pTxt === '2' || pTxt.indexOf('2') >= 0 || pTxt.indexOf('ثان') >= 0 || pTxt.indexOf('مسا') >= 0 || pTxt.indexOf('afternoon') >= 0) {
          dRaw = dRaw + '|2';
        } else if (pTxt === '1' || pTxt.indexOf('1') >= 0 || pTxt.indexOf('أول') >= 0 || pTxt.indexOf('اول') >= 0 || pTxt.indexOf('صباح') >= 0 || pTxt.indexOf('morning') >= 0) {
          dRaw = dRaw + '|1';
        }
      }
      if (parallelCol >= 0 && parallelCol < row.length) {
        var cell = String(row[parallelCol] || '').trim();
        if (!cell) continue;
        cell.split(/\s*[،·]\s*/).forEach(function (part) {
          var cn = cleanCourseToken(part);
          if (cn) schedule[cn] = dRaw;
        });
      } else if (courseCol >= 0 && courseCol < row.length) {
        var cn2 = cleanCourseToken(row[courseCol]);
        if (cn2) schedule[cn2] = dRaw;
      }
    }
    if (!Object.keys(schedule).length) {
      throw new Error(trImp('لم يتم العثور على أي مواد وتواريخ صالحة (YYYY-MM-DD) داخل الملف.', 'No valid courses and dates (YYYY-MM-DD) found in the file.'));
    }
    return schedule;
  }

  function exportScheduleXlsxLocal(scheduleObj, title, courseCounts, includeCounts, isEn) {
    if (typeof global.XLSX === 'undefined') {
      throw new Error(trImp('مكتبة تصدير Excel (SheetJS) غير متاحة حاليًا. يمكنك استخدام تصدير CSV أو الطباعة/PDF.', 'Excel export library (SheetJS) is currently unavailable. Use CSV export or Print/PDF.'));
    }
    var hasPeriods = Object.keys(scheduleObj || {}).some(function (c) { return String(scheduleObj[c] || '').indexOf('|') >= 0; });
    var byKey = {};
    Object.keys(scheduleObj || {}).forEach(function (c) {
      var ds = String(scheduleObj[c]);
      if (hasPeriods && ds.indexOf('|') < 0) ds = ds + '|1';
      if (!byKey[ds]) byKey[ds] = [];
      byKey[ds].push(String(c));
    });
    var arDays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var enDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var showCounts = !!(includeCounts && courseCounts);

    var aoa = [];
    aoa.push([title || (isEn ? 'Proposed Exam Schedule' : 'جدول الامتحانات المقترح')]);
    var headers;
    if (hasPeriods) {
      headers = isEn
        ? (showCounts ? ['Day', 'Date', 'Period', 'Scheduled Courses', 'Total Students'] : ['Day', 'Date', 'Period', 'Scheduled Courses'])
        : (showCounts ? ['اليوم', 'التاريخ', 'الفترة', 'المواد المجدولة بالتوازي', 'إجمالي الطلاب'] : ['اليوم', 'التاريخ', 'الفترة', 'المواد المجدولة بالتوازي']);
    } else {
      headers = isEn
        ? (showCounts ? ['Day', 'Date', 'Scheduled Courses', 'Total Students'] : ['Day', 'Date', 'Scheduled Courses'])
        : (showCounts ? ['اليوم', 'التاريخ', 'المواد المجدولة بالتوازي', 'إجمالي الطلاب'] : ['اليوم', 'التاريخ', 'المواد المجدولة بالتوازي']);
    }
    aoa.push(headers);

    Object.keys(byKey).sort().forEach(function (slotKey) {
      var parts = slotKey.split('|');
      var dIso = parts[0];
      var pNum = parts[1] || '1';
      var pLabel = isEn ? (pNum === '2' ? 'Period 2' : 'Period 1') : (pNum === '2' ? 'الفترة الثانية' : 'الفترة الأولى');
      var courses = byKey[slotKey].slice().sort();
      var dayName = '';
      try {
        var jsDay = new Date(dIso + 'T00:00:00Z').getUTCDay();
        dayName = isEn ? enDays[jsDay] : arDays[jsDay];
      } catch (_) {}
      var cCell = showCounts
        ? courses.map(function (c) { return c + ' (' + (courseCounts[c] || 0) + (isEn ? '' : ' طالب') + ')'; }).join(' ، ')
        : courses.join(' ، ');
      var totS = courses.reduce(function (acc, c) { return acc + (courseCounts[c] || 0); }, 0);
      if (hasPeriods) {
        aoa.push(showCounts ? [dayName, dIso, pLabel, cCell, totS] : [dayName, dIso, pLabel, cCell]);
      } else {
        aoa.push(showCounts ? [dayName, dIso, cCell, totS] : [dayName, dIso, cCell]);
      }
    });

    var ws = global.XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } }];
    ws['!cols'] = hasPeriods
      ? [{ wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 68 }].concat(showCounts ? [{ wch: 16 }] : [])
      : [{ wch: 14 }, { wch: 15 }, { wch: 70 }].concat(showCounts ? [{ wch: 16 }] : []);
    var wb = global.XLSX.utils.book_new();
    if (!isEn) {
      wb.Workbook = { Views: [{ RTL: true }] };
    }
    global.XLSX.utils.book_append_sheet(wb, ws, isEn ? 'Exam Schedule' : 'جدول الامتحانات');
    global.XLSX.writeFile(wb, 'exam_schedule.xlsx');
  }

  function downloadRegistrationTemplate(isEn) {
    var headers = isEn
      ? ['student_id', 'course_name', 'course_code', 'level']
      : ['كود الطالب', 'المقرر', 'كود المقرر', 'المستوى'];
    var sampleRows = isEn
      ? [
          ['20260001', 'Mathematics 1', 'MTH101', 'Level 1'],
          ['20260001', 'Physics 1', 'PHY101', 'Level 1'],
          ['20260002', 'Physics 1', 'PHY101', 'Level 1'],
          ['20260002', 'Programming 1', 'CSE101', 'Level 1']
        ]
      : [
          ['20260001', 'رياضيات 1', 'MTH101', 'الأول'],
          ['20260001', 'فيزياء 1', 'PHY101', 'الأول'],
          ['20260002', 'فيزياء 1', 'PHY101', 'الأول'],
          ['20260002', 'برمجة الحاسب 1', 'CSE101', 'الأول']
        ];
    if (typeof global.XLSX !== 'undefined') {
      var aoa = [headers].concat(sampleRows);
      var ws = global.XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 16 }, { wch: 30 }, { wch: 14 }, { wch: 14 }];
      var wb = global.XLSX.utils.book_new();
      if (!isEn) wb.Workbook = { Views: [{ RTL: true }] };
      global.XLSX.utils.book_append_sheet(wb, ws, isEn ? 'Registrations' : 'التسجيلات');
      global.XLSX.writeFile(wb, 'registrations_template.xlsx');
    } else {
      var csv = [headers].concat(sampleRows).map(function (r) {
        return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n');
      var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'registrations_template.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }

  function exportRegistrationsXlsx(registrations, studentNames, studentLevels, courseCodes, isEn) {
    var headers = isEn ? ['student_id', 'student_name', 'course_name', 'course_code', 'level'] : ['كود الطالب', 'اسم الطالب', 'المادة', 'كود المادة', 'المستوى'];
    var rows = [];
    Object.keys(registrations || {}).sort().forEach(function (sid) { var nm = (studentNames && studentNames[sid]) ? studentNames[sid] : '', lv = (studentLevels && studentLevels[sid]) ? studentLevels[sid] : ''; (registrations[sid] || []).slice().sort().forEach(function (c) { rows.push([sid, nm, c, (courseCodes && courseCodes[c]) ? courseCodes[c] : '', lv]); }); });
    if (typeof global.XLSX !== 'undefined') { var ws = global.XLSX.utils.aoa_to_sheet([headers].concat(rows)); ws['!cols'] = [{ wch: 16 }, { wch: 28 }, { wch: 30 }, { wch: 14 }, { wch: 14 }]; var wb = global.XLSX.utils.book_new(); if (!isEn) wb.Workbook = { Views: [{ RTL: true }] }; global.XLSX.utils.book_append_sheet(wb, ws, isEn ? 'Registrations' : 'التسجيلات'); global.XLSX.writeFile(wb, 'registrations_updated.xlsx'); return 'xlsx'; }
    var csv = [headers].concat(rows).map(function (r) { return r.map(function (c) { return '"' + String(c || '').replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); a.download = 'registrations_updated.csv'; document.body.appendChild(a); a.click(); document.body.removeChild(a); return 'csv';
  }
  async function parseLevelsFile(file, fallbackLevel) {
    var parsed = await rowsFromFile(file, null), rows = parsed.rows || [];
    if (!rows.length) throw new Error(trImp('الملف فارغ ولا يحتوي على بيانات.', 'The file is empty.'));
    var headerI = guessHeader(rows), hdrs = (rows[headerI] || []).map(norm), sTargets = new Set(ALIASES.student.map(norm)), lTargets = new Set(ALIASES.level.map(norm)), sCol = -1, lCol = -1;
    for (var i = 0; i < hdrs.length; i++) { if (sCol < 0 && sTargets.has(hdrs[i])) sCol = i; if (lCol < 0 && lTargets.has(hdrs[i])) lCol = i; }
    var startRow = headerI + 1; if (sCol < 0) { sCol = 0; startRow = 0; if (lCol < 0 && (rows[0] || []).length >= 2 && !fallbackLevel) lCol = 1; }
    var out = {}, count = 0;
    for (var r = startRow; r < rows.length; r++) { var row = rows[r] || [], sid = String(row[sCol] || '').trim(); if (!sid || sTargets.has(norm(sid))) continue; var lv = (lCol >= 0 && lCol < row.length) ? String(row[lCol] || '').trim() : String(fallbackLevel || '').trim(); if (!lv || lTargets.has(norm(lv))) continue; out[sid] = lv; count++; }
    if (!count) throw new Error(trImp('لم يتم العثور على أكواد طلاب ومستويات صالحة داخل الملف.', 'No valid student IDs and levels found in the file.'));
    return { levels: out, count: count };
  }
  global.Importers = { inspectUpload: inspectUpload, parseRegistrations: parseRegistrations, parseScheduleFile: parseScheduleFile, exportScheduleXlsxLocal: exportScheduleXlsxLocal, downloadRegistrationTemplate: downloadRegistrationTemplate, exportRegistrationsXlsx: exportRegistrationsXlsx, parseLevelsFile: parseLevelsFile };
})(typeof window !== 'undefined' ? window : globalThis);
