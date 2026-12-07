(function (global) {
  'use strict';

  var DEFAULT_DIFFICULTY_TARGETS = { easy: 1, medium: 2, hard: 3 };
  function trCore(ar, en) {
    return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en') ? en : ar;
  }

  function isoToOrdinal(iso) {
    var parts = String(iso || '').trim().split('-');
    if (parts.length !== 3) throw new Error(trCore('تاريخ غير صالح: ', 'Invalid date: ') + iso);
    var y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d) || y < 1970 || m < 1 || m > 12 || d < 1 || d > 31) {
      throw new Error(trCore('تاريخ غير صالح: ', 'Invalid date: ') + iso);
    }
    var ms = Date.UTC(y, m - 1, d);
    var dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (m - 1) || dt.getUTCDate() !== d) {
      throw new Error(trCore('تاريخ غير صالح: ', 'Invalid date: ') + iso);
    }
    return Math.floor(ms / 86400000);
  }

  function ordinalToIso(ord) {
    var dt = new Date(ord * 86400000);
    var y = dt.getUTCFullYear();
    var m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    var d = String(dt.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  // Python-compatible weekday: 0=Mon, 1=Tue, 2=Wed, 3=Thu, 4=Fri, 5=Sat, 6=Sun
  function ordinalPyWeekday(ord) {
    var jsDay = new Date(ord * 86400000).getUTCDay(); // 0=Sun..6=Sat
    return (jsDay + 6) % 7;
  }

  function normalizeDifficultyTargets(difficultyTargets) {
    var out = {
      easy: DEFAULT_DIFFICULTY_TARGETS.easy,
      medium: DEFAULT_DIFFICULTY_TARGETS.medium,
      hard: DEFAULT_DIFFICULTY_TARGETS.hard
    };
    if (difficultyTargets) {
      ['easy', 'medium', 'hard'].forEach(function (k) {
        if (difficultyTargets[k] !== undefined && difficultyTargets[k] !== null) {
          var val = Math.floor(Number(difficultyTargets[k]));
          if (isNaN(val) || val < 0 || val > 7) {
            throw new Error(trCore('أيام الاستعداد المستهدفة يجب أن تكون بين 0 و7 أيام', 'Target study days must be between 0 and 7.'));
          }
          out[k] = val;
        }
      });
    }
    return out;
  }

  function normalizeCourseTargets(courseTargets) {
    var out = {};
    if (!courseTargets) return out;
    Object.keys(courseTargets).forEach(function (c) {
      var v = courseTargets[c];
      if (v === null || v === undefined || String(v).trim() === '') return;
      var val = Math.floor(Number(v));
      if (isNaN(val) || val < 0 || val > 7) {
        throw new Error(trCore("أيام الاستعداد المخصصة للمادة '" + c + "' يجب أن تكون بين 0 و7 أيام", "Custom study days for '" + c + "' must be between 0 and 7."));
      }
      out[String(c)] = val;
    });
    return out;
  }

  function resolveCourseTarget(course, difficulties, difficultyTargets, courseTargets) {
    if (courseTargets && courseTargets[course] !== undefined) return courseTargets[course];
    var diff = String((difficulties && difficulties[course]) || 'medium').toLowerCase();
    if (difficultyTargets && difficultyTargets[diff] !== undefined) return difficultyTargets[diff];
    return (difficultyTargets && difficultyTargets.medium !== undefined) ? difficultyTargets.medium : 2;
  }

  function defaultExamRequired(courses, coursesWithoutDates) {
    var out = {};
    (courses || []).forEach(function (c) { out[String(c)] = true; });
    return out;
  }

  function requiredExam(course, examRequired) {
    return !(examRequired && examRequired[course] === false);
  }

  function effectiveStudyGapOrd(ord1, ord2, nonStudyOrds) {
    if (ord2 <= ord1) return 0;
    var rawGap = (ord2 - ord1) - 1;
    if (!nonStudyOrds || !nonStudyOrds.length || rawGap <= 0) return Math.max(0, rawGap);
    var excluded = 0;
    for (var i = 0; i < nonStudyOrds.length; i++) {
      var h = nonStudyOrds[i];
      if (h > ord1 && h < ord2) excluded++;
    }
    return Math.max(0, rawGap - excluded);
  }

  function effectiveStudyGap(d1Iso, d2Iso, nonStudyHolidays) {
    var ords = (nonStudyHolidays || []).map(isoToOrdinal);
    return effectiveStudyGapOrd(isoToOrdinal(d1Iso), isoToOrdinal(d2Iso), ords);
  }

  function pairKey(a, b) {
    return a < b ? (a + '\u0000' + b) : (b + '\u0000' + a);
  }

  function pairGapPenalty(gapEff, targetDest) {
    if (gapEff === 0) return 15 + 10 * targetDest;
    var shortfall = targetDest - gapEff;
    if (shortfall <= 0) return 0;
    return shortfall * shortfall;
  }

  function multiConsecPenalty(consecPairs, fairnessMode) {
    if (consecPairs < 2) return 0;
    if (fairnessMode === 'progressive') {
      // Progressive Fairness 2.0: 2nd consecutive pair = +100; 3rd and each additional pair = +300
      return 100 + (consecPairs - 2) * 300;
    }
    // Standard (default): +40 per extra consecutive pair
    return (consecPairs - 1) * 40;
  }

  function resolveStudentWeight(studentId, studentWeights) {
    if (!studentWeights || typeof studentWeights !== 'object') return 1;
    var raw = studentWeights[studentId];
    if (raw === undefined || raw === null) return 1;
    var n = Math.round(Number(raw));
    if (!isFinite(n) || n < 1) return 1;
    return Math.min(100, n);
  }

  function normalizeTwoPeriodCap(cap, allowEasyMedium) { if (cap === 'open' || cap === 'flexible' || cap === 'strict_em' || cap === 'strict_ee') return cap; return allowEasyMedium ? 'strict_em' : 'strict_ee'; }
  function normalizeTwoPeriodPenaltyMode(pm) { if (pm === 'balanced' || pm === 'flexible' || pm === 'realistic') return pm; return 'emergency'; }
  function computeWorstPossiblePenalty(registrations, difficulties, examRequired, difficultyTargets, courseTargets, options) {
    difficulties = difficulties || {}; examRequired = examRequired || {}; options = options || {};
    var c3Mode = options.consecutive3Mode || options.consecutive_3_mode || 'hard';
    var fairness = (options.fairnessMultiConsec !== undefined) ? !!options.fairnessMultiConsec : (options.fairness_multi_consec !== undefined ? !!options.fairness_multi_consec : true);
    var rawFmEv = options.fairnessMode || options.fairness_mode || 'standard', fairnessMode = (rawFmEv === 'progressive') ? 'progressive' : 'standard';
    var studentWeights = options.studentWeights || options.student_weights || null, twoPeriodMode = !!(options.twoPeriodMode || options.two_period_mode);
    var allowEasyMediumSameDay = !!(options.allowEasyMediumSameDay || options.allow_easy_medium_same_day);
    var twoPeriodCap = normalizeTwoPeriodCap(options.twoPeriodCap || options.two_period_cap, allowEasyMediumSameDay);
    var twoPeriodPenaltyMode = normalizeTwoPeriodPenaltyMode(options.twoPeriodPenaltyMode || options.two_period_penalty_mode);
    var useVisibleScale = (options.useVisibleScale !== undefined) ? !!options.useVisibleScale : true;
    var targets = normalizeDifficultyTargets(difficultyTargets), cTargets = normalizeCourseTargets(courseTargets);
    var hardT = targets.hard !== undefined ? targets.hard : 3, combEE = pairGapPenalty(0, hardT), combOther = pairGapPenalty(0, Math.min(7, hardT + 1));
    var pairOrder = [['hard','hard'],['medium','hard'],['medium','medium'],['easy','hard'],['easy','medium'],['easy','easy']], allowedPairSpecs = [];
    if (twoPeriodMode) {
      for (var pi = 0; pi < pairOrder.length; pi++) {
        var pa = pairOrder[pi][0], pb = pairOrder[pi][1], pol = sameDayPairPolicy(pa, pb, twoPeriodCap, twoPeriodPenaltyMode);
        if (pol.allowed) allowedPairSpecs.push({ a: pa, b: pb, cost: (useVisibleScale ? pol.pressure : pol.penalty) + ((pa === 'easy' && pb === 'easy') ? combEE : combOther) });
      }
    }
    var worstTotal = 0, evalStudents = 0;
    Object.keys(registrations || {}).forEach(function (student) {
      var enrolled = Array.from(new Set((registrations[student] || []).map(function (c) { return String(c || '').trim(); }).filter(function (c) { return c && requiredExam(c, examRequired); })));
      var k = enrolled.length; if (k === 0) return; evalStudents++; if (k < 2) return;
      var sW = resolveStudentWeight(student, studentWeights), sWorst = 0;
      var tList = enrolled.map(function (c) { return resolveCourseTarget(c, difficulties, targets, cTargets); }).sort(function (a, b) { return a - b; });
      for (var i = 0; i < k; i++) for (var j = i + 1; j < k; j++) sWorst += pairGapPenalty(twoPeriodMode ? Math.max(0, Math.ceil((j - i + 1) / 2) - 2) : (j - i - 1), tList[j]);
      if (fairness && k >= 4) sWorst += multiConsecPenalty(k - 1, fairnessMode);
      if (c3Mode === 'soft' && k >= 3) sWorst += (k - 2) * 250;
      if (twoPeriodMode && allowedPairSpecs.length) {
        var eCnt = 0, mCnt = 0, hCnt = 0;
        for (var ei = 0; ei < k; ei++) { var df = String(difficulties[enrolled[ei]] || 'medium').toLowerCase(); if (df === 'easy') eCnt++; else if (df === 'hard') hCnt++; else mCnt++; }
        for (var sp = 0; sp < allowedPairSpecs.length; sp++) {
          var spec = allowedPairSpecs[sp], cnt = 0;
          if (spec.a === 'hard' && spec.b === 'hard') { cnt = Math.floor(hCnt / 2); hCnt -= cnt * 2; }
          else if (spec.a === 'medium' && spec.b === 'hard') { cnt = Math.min(mCnt, hCnt); mCnt -= cnt; hCnt -= cnt; }
          else if (spec.a === 'medium' && spec.b === 'medium') { cnt = Math.floor(mCnt / 2); mCnt -= cnt * 2; }
          else if (spec.a === 'easy' && spec.b === 'hard') { cnt = Math.min(eCnt, hCnt); eCnt -= cnt; hCnt -= cnt; }
          else if (spec.a === 'easy' && spec.b === 'medium') { cnt = Math.min(eCnt, mCnt); eCnt -= cnt; mCnt -= cnt; }
          else if (spec.a === 'easy' && spec.b === 'easy') { cnt = Math.floor(eCnt / 2); eCnt -= cnt * 2; }
          if (cnt > 0) sWorst += cnt * spec.cost;
        }
      }
      worstTotal += sWorst * sW;
    });
    return { worst_possible_penalty: worstTotal, evaluated_student_count: evalStudents };
  }

  function buildConflicts(registrations, examRequired) {
    var coursesSet = new Set();
    var pairStudents = {}; // key -> Set(student)
    var pairMeta = {};     // key -> [a, b]
    Object.keys(registrations || {}).forEach(function (student) {
      var cs = registrations[student] || [];
      var eligibleSet = new Set();
      for (var i = 0; i < cs.length; i++) {
        var c = String(cs[i] || '').trim();
        if (!c) continue;
        coursesSet.add(c);
        if (requiredExam(c, examRequired)) eligibleSet.add(c);
      }
      var eligible = Array.from(eligibleSet).sort();
      for (var i2 = 0; i2 < eligible.length; i2++) {
        for (var j2 = i2 + 1; j2 < eligible.length; j2++) {
          var a = eligible[i2], b = eligible[j2];
          var k = a + '\u0000' + b;
          if (!pairStudents[k]) {
            pairStudents[k] = new Set();
            pairMeta[k] = [a, b];
          }
          pairStudents[k].add(String(student));
        }
      }
    });
    var pairs = [];
    var counts = {};
    Object.keys(pairMeta).sort().forEach(function (k) {
      pairs.push(pairMeta[k]);
      counts[k] = pairStudents[k].size;
    });
    return {
      courses: Array.from(coursesSet).sort(),
      pairs: pairs,
      counts: counts
    };
  }

  function eligibleDates(startIso, endIso, blockedWeekdays, holidays) {
    var sOrd = isoToOrdinal(startIso);
    var eOrd = isoToOrdinal(endIso);
    if (eOrd < sOrd) throw new Error(trCore('تاريخ النهاية يجب ألا يسبق تاريخ البداية', 'End date must not be earlier than start date.'));
    var blocked = new Set((blockedWeekdays || []).map(Number));
    var holSet = new Set((holidays || []).map(isoToOrdinal));
    var days = [];
    for (var ord = sOrd; ord <= eOrd; ord++) {
      if (!blocked.has(ordinalPyWeekday(ord)) && !holSet.has(ord)) {
        days.push(ordinalToIso(ord));
      }
    }
    return days;
  }

  function eligibleDatesHorizon(startIso, maxHorizonDays, blockedWeekdays, holidays) {
    var h = Math.floor(Number(maxHorizonDays) || 60);
    if (h < 1) throw new Error(trCore('أفق البحث يجب أن يكون يومًا واحدًا على الأقل', 'Search horizon must be at least 1 day.'));
    var sOrd = isoToOrdinal(startIso);
    var endIso = ordinalToIso(sOrd + h - 1);
    return {
      endDate: endIso,
      dates: eligibleDates(startIso, endIso, blockedWeekdays, holidays)
    };
  }

  function applyManualConflictOverrides(basePairs, overrides) {
    var pairMap = {};
    (basePairs || []).forEach(function (p) {
      var a = p[0] < p[1] ? p[0] : p[1];
      var b = p[0] < p[1] ? p[1] : p[0];
      pairMap[a + '\u0000' + b] = [a, b];
    });
    var audit = [];
    var nowIso = new Date().toISOString().slice(0, 19) + 'Z';
    (overrides || []).forEach(function (item) {
      var a = String(item.course_a || '').trim();
      var b = String(item.course_b || '').trim();
      var action = String(item.action || '').trim().toLowerCase();
      var reason = String(item.reason || '').trim();
      if (!a || !b || a === b || (action !== 'add' && action !== 'remove')) {
        throw new Error(trCore('كل قيد يدوي يحتاج مادتين مختلفتين وإجراء صحيح (add/remove)', 'Each manual override requires two different courses and a valid action (add/remove).'));
      }
      var p0 = a < b ? a : b;
      var p1 = a < b ? b : a;
      var k = p0 + '\u0000' + p1;
      if (action === 'add') pairMap[k] = [p0, p1];
      else delete pairMap[k];
      audit.push({ course_a: p0, course_b: p1, action: action, reason: reason, timestamp: item.timestamp || nowIso });
    });
    var finalPairs = Object.keys(pairMap).sort().map(function (k) { return pairMap[k]; });
    return { finalPairs: finalPairs, audit: audit, pairSet: new Set(Object.keys(pairMap)) };
  }

  function validateTitaniumLinks(titaniumLinks, effectivePairSet, writtenCoursesSet) {
    var normalized = [];
    var seen = new Set();
    (titaniumLinks || []).forEach(function (rawGrp, idx) {
      var grp = Array.from(new Set((rawGrp || []).map(function (c) { return String(c || '').trim(); }).filter(Boolean))).sort();
      if (grp.length < 2) throw new Error(trCore('مجموعة نفس اليوم رقم ' + (idx + 1) + ' يجب أن تحتوي على مادتين على الأقل', 'Same-day group #' + (idx + 1) + ' must contain at least 2 courses.'));
      grp.forEach(function (c) {
        if (!writtenCoursesSet.has(c)) throw new Error(trCore("المادة '" + c + "' في مجموعة نفس اليوم رقم " + (idx + 1) + ' ليست ضمن مواد الامتحان التحريري', "Course '" + c + "' in same-day group #" + (idx + 1) + ' is not a written-exam course.'));
        if (seen.has(c)) throw new Error(trCore("المادة '" + c + "' مكررة في أكثر من مجموعة نفس يوم", "Course '" + c + "' is duplicated across multiple same-day groups."));
        seen.add(c);
      });
      for (var i = 0; i < grp.length; i++) {
        for (var j = i + 1; j < grp.length; j++) {
          if (effectivePairSet.has(grp[i] + '\u0000' + grp[j])) {
            throw new Error(trCore("تعارض داخل مجموعة نفس اليوم رقم " + (idx + 1) + ": لا يمكن وضع '" + grp[i] + "' و'" + grp[j] + "' في نفس اليوم لوجود تعارض بينهما", "Conflict inside same-day group #" + (idx + 1) + ": cannot place '" + grp[i] + "' and '" + grp[j] + "' on the same day."));
          }
        }
      }
      normalized.push(grp);
    });
    return normalized;
  }

  function scheduleSimilarity(schedA, schedB) {
    if (!schedA || !schedB) return 0;
    var keysA = Object.keys(schedA);
    var keysB = Object.keys(schedB);
    var allKeys = new Set(keysA.concat(keysB));
    if (allKeys.size === 0) return 1;
    var same = 0;
    allKeys.forEach(function (k) {
      if (schedA[k] && schedB[k] && schedA[k] === schedB[k]) same++;
    });
    return same / allKeys.size;
  }

  function parseSlotToken(token) {
    var raw = String(token || '').trim();
    if (!raw) return null;
    var parts = raw.split('|');
    var ds = parts[0].trim();
    var hasP = parts.length > 1 && (parts[1].trim() === '1' || parts[1].trim() === '2');
    var p = hasP ? Number(parts[1].trim()) : 1;
    var ord = isoToOrdinal(ds);
    var iso = ordinalToIso(ord);
    return { ord: ord, iso: iso, period: p, hasPeriod: hasP, slotKey: hasP ? (iso + '|' + p) : iso };
  }

  var SAME_DAY_PAIR_TABLE = {
    'easy|easy':     { rank: 0, pressureOk: 30,  pressure: 30,  emergency: 500,  balanced: 250,  flexible: 100, realistic: 30  },
    'easy|medium':   { rank: 1, pressureOk: 45,  pressure: 45,  emergency: 750,  balanced: 400,  flexible: 150, realistic: 45  },
    'easy|hard':     { rank: 2, pressureOk: 65,  pressure: 65,  emergency: 1100, balanced: 600,  flexible: 240, realistic: 65  },
    'medium|medium': { rank: 3, pressureOk: 80,  pressure: 80,  emergency: 1400, balanced: 750,  flexible: 300, realistic: 80  },
    'medium|hard':   { rank: 4, pressureOk: 110, pressure: 110, emergency: 2000, balanced: 1100, flexible: 450, realistic: 110 },
    'hard|hard':     { rank: 5, pressureOk: 150, pressure: 150, emergency: 3000, balanced: 1600, flexible: 700, realistic: 150 }
  };
  var TWO_PERIOD_CAP_MAX_RANK = { strict_ee: 0, strict_em: 1, flexible: 3, open: 5 };
  function sameDayPairPolicy(diffA, diffB, capOrAllowEasyMedium, penaltyMode) {
    var da = String(diffA || 'medium').toLowerCase(), db = String(diffB || 'medium').toLowerCase();
    if (da !== 'easy' && da !== 'medium' && da !== 'hard') da = 'medium';
    if (db !== 'easy' && db !== 'medium' && db !== 'hard') db = 'medium';
    var ordMap = { easy: 0, medium: 1, hard: 2 }, key = (ordMap[da] <= ordMap[db]) ? (da + '|' + db) : (db + '|' + da);
    var rec = SAME_DAY_PAIR_TABLE[key] || SAME_DAY_PAIR_TABLE['medium|medium'];
    var cap = (typeof capOrAllowEasyMedium === 'string') ? normalizeTwoPeriodCap(capOrAllowEasyMedium, false) : (capOrAllowEasyMedium ? 'strict_em' : 'strict_ee');
    var pm = normalizeTwoPeriodPenaltyMode(penaltyMode), maxRank = TWO_PERIOD_CAP_MAX_RANK[cap] !== undefined ? TWO_PERIOD_CAP_MAX_RANK[cap] : 0;
    var allowed = rec.rank <= maxRank;
    return { allowed: allowed, rank: rec.rank, penalty: allowed ? rec[pm] : 0, steeringPenalty: rec[pm], pressure: rec.pressure, pressureOk: rec.pressureOk };
  }

  function evaluateSchedule(schedule, registrations, difficulties, examRequired, nonStudyHolidays, difficultyTargets, courseTargets, maxStudentsPerDay, options) {
    difficulties = difficulties || {};
    examRequired = examRequired || {};
    options = options || {};
    var c3Mode = options.consecutive3Mode || options.consecutive_3_mode || 'hard';
    if (c3Mode !== 'hard' && c3Mode !== 'soft' && c3Mode !== 'off') c3Mode = 'hard';
    var fairness = (options.fairnessMultiConsec !== undefined)
      ? !!options.fairnessMultiConsec
      : (options.fairness_multi_consec !== undefined ? !!options.fairness_multi_consec : true);
    var manualOverrides = options.manualOverrides || options.manual_overrides || null;
    var titaniumLinks = options.titaniumLinks || options.titanium_links || null;
    var allowEasyMediumSameDay = !!(options.allowEasyMediumSameDay || options.allow_easy_medium_same_day);
    var twoPeriodCap = normalizeTwoPeriodCap(options.twoPeriodCap || options.two_period_cap, allowEasyMediumSameDay);
    var twoPeriodPenaltyMode = normalizeTwoPeriodPenaltyMode(options.twoPeriodPenaltyMode || options.two_period_penalty_mode);
    var twoPeriodActive = !!(options.twoPeriodMode || options.two_period_mode);
    var rawFmEv2 = options.fairnessMode || options.fairness_mode || 'standard';
    var fairnessMode = (rawFmEv2 === 'progressive') ? 'progressive' : 'standard';
    var studentWeights = options.studentWeights || options.student_weights || null;
    var totalStudentWeight = 0;

    var nonStudyList = Array.from(new Set((nonStudyHolidays || []).filter(Boolean))).sort();
    var nonStudyOrds = nonStudyList.map(isoToOrdinal);
    var targets = normalizeDifficultyTargets(difficultyTargets);
    var cTargets = normalizeCourseTargets(courseTargets);
    var capLimit = (maxStudentsPerDay && Number(maxStudentsPerDay) > 0) ? Math.floor(Number(maxStudentsPerDay)) : null;

    var allRegCourses = new Set();
    Object.keys(registrations || {}).forEach(function (s) {
      (registrations[s] || []).forEach(function (c) {
        var cs = String(c || '').trim();
        if (cs) allRegCourses.add(cs);
      });
    });

    var parsedOrd = {};
    var parsedIso = {};
    var parsedPeriod = {};
    var parsedSlotKey = {};
    Object.keys(schedule || {}).forEach(function (c) {
      if (requiredExam(c, examRequired)) {
        var ds = String(schedule[c] || '').trim();
        if (!ds) return;
        try {
          var tok = parseSlotToken(ds);
          if (!tok) return;
          parsedOrd[c] = tok.ord;
          parsedIso[c] = tok.iso;
          parsedPeriod[c] = tok.period;
          if (tok.hasPeriod) twoPeriodActive = true;
          parsedSlotKey[c] = tok.iso + '|' + tok.period;
        } catch (_) {
          // Ignore incomplete/malformed date token so the rest of the schedule still evaluates
        }
      }
    });

    var unknownCourses = Object.keys(parsedIso).filter(function (c) { return !allRegCourses.has(c); }).sort();
    var allExamCourses = Array.from(allRegCourses).filter(function (c) { return requiredExam(c, examRequired); });

    // Optional manual conflict overrides: if provided, determine effective conflict pairs
    var effectivePairSet = null;
    if (manualOverrides && manualOverrides.length) {
      var baseBuilt = buildConflicts(registrations, examRequired);
      effectivePairSet = applyManualConflictOverrides(baseBuilt.pairs, manualOverrides).pairSet;
    }

    var courseConflicts = {}; // k -> { a, b, students: Set, manualOnly?: bool }
    var courseStudents = {};  // c -> Set(student)
    var studentDates = {};    // s -> [{ ord, iso, course }]
    var missing = [];

    Object.keys(registrations || {}).forEach(function (student) {
      var enrolled = Array.from(new Set((registrations[student] || []).map(function (c) { return String(c || '').trim(); }).filter(function (c) {
        return c && requiredExam(c, examRequired);
      }))).sort();
      enrolled.forEach(function (course) {
        if (!courseStudents[course]) courseStudents[course] = new Set();
        courseStudents[course].add(String(student));
        if (parsedOrd[course] === undefined) {
          missing.push({ student: String(student), course: course });
        } else {
          if (!studentDates[student]) studentDates[student] = [];
          studentDates[student].push({ ord: parsedOrd[course], iso: parsedIso[course], course: course });
        }
      });
      for (var i = 0; i < enrolled.length; i++) {
        var a = enrolled[i];
        if (parsedOrd[a] === undefined) continue;
        for (var j = i + 1; j < enrolled.length; j++) {
          var b = enrolled[j];
          if (parsedOrd[b] !== undefined && parsedOrd[a] === parsedOrd[b]) {
            var k = a + '\u0000' + b;
            if (effectivePairSet && !effectivePairSet.has(k)) continue;
            if (!twoPeriodActive || parsedPeriod[a] === parsedPeriod[b]) {
              if (!courseConflicts[k]) courseConflicts[k] = { a: a, b: b, students: new Set() };
              courseConflicts[k].students.add(String(student));
            } else {
              var pol = sameDayPairPolicy(difficulties[a], difficulties[b], twoPeriodCap, twoPeriodPenaltyMode);
              if (!pol.allowed) {
                if (!courseConflicts[k]) courseConflicts[k] = { a: a, b: b, students: new Set(), same_day_forbidden: true };
                courseConflicts[k].students.add(String(student));
              }
            }
          }
        }
      }
    });

    // Also check manually added conflicts (even if 0 shared students)
    if (effectivePairSet) {
      effectivePairSet.forEach(function (k) {
        var parts = k.split('\u0000');
        var a = parts[0], b = parts[1];
        if (parsedOrd[a] !== undefined && parsedOrd[b] !== undefined && parsedOrd[a] === parsedOrd[b]) {
          if (!courseConflicts[k]) {
            courseConflicts[k] = { a: a, b: b, students: new Set(), manual_override: true };
          }
        }
      });
    }

    // Check Course Date Constraints (pin / range) if provided
    var courseDateConstraints = options.courseDateConstraints || options.course_date_constraints || [];
    var dateConstraintViolations = [];
    if (courseDateConstraints && courseDateConstraints.length) {
      courseDateConstraints.forEach(function (dc) {
        if (!dc || !dc.course) return;
        var iso = parsedIso[dc.course];
        if (!iso) return;
        if (dc.type === 'pin' && dc.date) {
          if (iso !== dc.date) {
            dateConstraintViolations.push({ course: dc.course, type: 'pin', expected: dc.date, actual: iso });
          }
        } else if (dc.type === 'range') {
          var badMin = dc.min_date && iso < dc.min_date;
          var badMax = dc.max_date && iso > dc.max_date;
          if (badMin || badMax) {
            dateConstraintViolations.push({ course: dc.course, type: 'range', min_date: dc.min_date || null, max_date: dc.max_date || null, actual: iso });
          }
        }
      });
    }

    // Check Titanium Links violations if provided
    var titaniumViolations = [];
    if (titaniumLinks && titaniumLinks.length) {
      titaniumLinks.forEach(function (grp, idx) {
        var datesFound = new Set();
        (grp || []).forEach(function (c) {
          if (parsedIso[c]) datesFound.add(parsedIso[c]);
        });
        if (datesFound.size > 1) {
          titaniumViolations.push({ group_index: idx + 1, courses: grp.slice(), dates: Array.from(datesFound).sort() });
        }
      });
    }

    var courseStudentCounts = {};
    Object.keys(courseStudents).forEach(function (c) { courseStudentCounts[c] = courseStudents[c].size; });

    var dailyCourses = {};
    var allScheduledOrds = [];
    Object.keys(parsedIso).forEach(function (c) {
      var iso = parsedIso[c];
      if (!dailyCourses[iso]) dailyCourses[iso] = [];
      dailyCourses[iso].push(c);
      allScheduledOrds.push(parsedOrd[c]);
    });

    var slotCourses = {};
    Object.keys(parsedIso).forEach(function (c) {
      var sk = twoPeriodActive ? parsedSlotKey[c] : parsedIso[c];
      if (!slotCourses[sk]) slotCourses[sk] = [];
      slotCourses[sk].push(c);
    });
    var dailyStudentLoads = {};
    var slotStudentLoads = {};
    var daysExceedingCapacity = [];
    var maxDailyStudents = 0;
    Object.keys(dailyCourses).sort().forEach(function (dIso) {
      var csSorted = dailyCourses[dIso].slice().sort();
      var totalSeats = 0;
      var cList = csSorted.map(function (c) {
        var cnt = courseStudentCounts[c] || 0;
        totalSeats += cnt;
        return { course: c, students: cnt };
      });
      if (!twoPeriodActive) {
        if (totalSeats > maxDailyStudents) maxDailyStudents = totalSeats;
        var exceeds = !!(capLimit && totalSeats > capLimit);
        dailyStudentLoads[dIso] = { total_students: totalSeats, course_count: csSorted.length, courses: cList, exceeds_capacity: exceeds };
        if (exceeds) daysExceedingCapacity.push({ date: dIso, total_students: totalSeats, limit: capLimit });
      } else {
        dailyStudentLoads[dIso] = { total_students: totalSeats, course_count: csSorted.length, courses: cList, exceeds_capacity: false };
      }
    });
    if (twoPeriodActive) {
      Object.keys(slotCourses).sort().forEach(function (sk) {
        var csSorted = slotCourses[sk].slice().sort();
        var totalSeats = 0;
        var cList = csSorted.map(function (c) {
          var cnt = courseStudentCounts[c] || 0;
          totalSeats += cnt;
          return { course: c, students: cnt };
        });
        if (totalSeats > maxDailyStudents) maxDailyStudents = totalSeats;
        var exceeds = !!(capLimit && totalSeats > capLimit);
        slotStudentLoads[sk] = { total_students: totalSeats, course_count: csSorted.length, courses: cList, exceeds_capacity: exceeds };
        if (exceeds) daysExceedingCapacity.push({ date: sk, total_students: totalSeats, limit: capLimit });
      });
    }

    var studentsConsecutive = new Set();
    var students3Day = new Set();
    var studentsMultiConsec = new Set();
    var consecutivePairs = 0;
    var gapHistogram = {};
    var difficultyShortfalls = 0;
    var totalNonFirstExams = 0;
    var perStudent = [];
    var objectiveScore = 0;
    var internalObjectiveScore = 0;
    var weightedObjectiveScore = 0;
    var hardC3Violations = 0;
    var sameDayDoubleStudents = new Set();
    var sameDayDoublePairs = 0;
    var totalGapCount = 0;
    var totalGapSum = 0;

    Object.keys(studentDates).forEach(function (student) {
      var items = studentDates[student];
      items.sort(function (x, y) { return x.ord !== y.ord ? (x.ord - y.ord) : x.course.localeCompare(y.course); });
      var uniqOrds = [];
      for (var i = 0; i < items.length; i++) {
        if (!uniqOrds.length || uniqOrds[uniqOrds.length - 1] !== items[i].ord) uniqOrds.push(items[i].ord);
      }
      var maxRun = 1, run = 1, studentConsecPairs = 0;
      var studentGaps = [];
      var prevDayMap = {};
      for (var u = 0; u < uniqOrds.length - 1; u++) {
        var aOrd = uniqOrds[u], bOrd = uniqOrds[u + 1];
        prevDayMap[bOrd] = aOrd;
        var g = effectiveStudyGapOrd(aOrd, bOrd, nonStudyOrds);
        studentGaps.push(g);
        totalGapCount++;
        totalGapSum += g;
        gapHistogram[String(g)] = (gapHistogram[String(g)] || 0) + 1;
        if (g === 0) {
          consecutivePairs++;
          studentConsecPairs++;
          studentsConsecutive.add(student);
          run++;
        } else {
          run = 1;
        }
        if (run > maxRun) maxRun = run;
      }
      if (maxRun >= 3) students3Day.add(student);
      if (studentConsecPairs >= 2) studentsMultiConsec.add(student);

      // Detect double-exam days in two-period mode: Easy+Easy => Hard target (3d), Easy+Medium => Hard+1 (4d)
      var doubleDayCombTarget = {};
      if (twoPeriodActive) {
        var byOrdTmp = {};
        items.forEach(function (it) {
          if (!byOrdTmp[it.ord]) byOrdTmp[it.ord] = [];
          byOrdTmp[it.ord].push(String(difficulties[it.course] || 'medium').toLowerCase());
        });
        var hardT = targets.hard !== undefined ? targets.hard : 3;
        Object.keys(byOrdTmp).forEach(function (oKey) {
          var dsArr = byOrdTmp[oKey];
          if (dsArr.length >= 2) {
            var allEasy = dsArr.every(function (d) { return d === 'easy'; });
            doubleDayCombTarget[Number(oKey)] = allEasy ? hardT : Math.min(7, hardT + 1);
          }
        });
      }

      var shortfalls = [];
      var examsDetail = items.map(function (it) {
        var diff = String(difficulties[it.course] || 'medium').toLowerCase();
        var baseTarget = resolveCourseTarget(it.course, difficulties, targets, cTargets);
        var combT = doubleDayCombTarget[it.ord];
        var effTarget = combT !== undefined ? Math.max(baseTarget, combT) : baseTarget;
        var gapBefore = (prevDayMap[it.ord] !== undefined) ? effectiveStudyGapOrd(prevDayMap[it.ord], it.ord, nonStudyOrds) : null;
        if (gapBefore !== null) {
          totalNonFirstExams++;
          if (gapBefore < effTarget) {
            difficultyShortfalls++;
            shortfalls.push({ course: it.course, gap_days: gapBefore, target_days: effTarget, difficulty: diff });
          }
        }
        return { course: it.course, date: it.iso, period: parsedPeriod[it.course] || 1, ord: it.ord, difficulty: diff, gap_before: gapBefore, target_days: effTarget, base_target: baseTarget, combined_same_day: combT !== undefined };
      });

      var sW = resolveStudentWeight(student, studentWeights); totalStudentWeight += sW;
      var studentPenalty = 0, studentObjVisible = 0, studentObjInternal = 0, studentSameDayPairs = 0;
      for (var ie = 0; ie < examsDetail.length; ie++) {
        var d1o = examsDetail[ie].ord;
        for (var je = ie + 1; je < examsDetail.length; je++) {
          var d2o = examsDetail[je].ord;
          if (d2o === d1o) {
            if (twoPeriodActive && examsDetail[ie].period !== examsDetail[je].period) {
              var sdPol = sameDayPairPolicy(examsDetail[ie].difficulty, examsDetail[je].difficulty, twoPeriodCap, twoPeriodPenaltyMode), visPairPen = sdPol.pressure;
              studentObjInternal += sdPol.allowed ? sdPol.penalty : sdPol.steeringPenalty; studentObjVisible += visPairPen; studentPenalty += visPairPen;
              sameDayDoublePairs++; studentSameDayPairs++; sameDayDoubleStudents.add(student);
            }
            continue;
          }
          var pPen = pairGapPenalty(effectiveStudyGapOrd(d1o, d2o, nonStudyOrds), examsDetail[je].base_target);
          studentObjInternal += pPen; studentObjVisible += pPen; studentPenalty += pPen;
        }
      }
      if (twoPeriodActive) {
        Object.keys(doubleDayCombTarget).forEach(function (oKey) {
          var oNum = Number(oKey);
          if (prevDayMap[oNum] !== undefined) { var combPen = pairGapPenalty(effectiveStudyGapOrd(prevDayMap[oNum], oNum, nonStudyOrds), doubleDayCombTarget[oNum]); studentObjInternal += combPen; studentObjVisible += combPen; studentPenalty += combPen; }
        });
      }
      if (items.length >= 4 && studentConsecPairs >= 2) { studentPenalty += multiConsecPenalty(studentConsecPairs, 'standard'); if (fairness) { var fPen = multiConsecPenalty(studentConsecPairs, fairnessMode); studentObjInternal += fPen; studentObjVisible += fPen; } }
      for (var kd = 0; kd < uniqOrds.length - 2; kd++) {
        if (effectiveStudyGapOrd(uniqOrds[kd], uniqOrds[kd + 1], nonStudyOrds) === 0 && effectiveStudyGapOrd(uniqOrds[kd + 1], uniqOrds[kd + 2], nonStudyOrds) === 0) {
          if (c3Mode === 'hard') hardC3Violations += 1; else if (c3Mode === 'soft') { studentObjInternal += 250; studentObjVisible += 250; studentPenalty += 250; }
        }
      }
      objectiveScore += studentObjVisible; internalObjectiveScore += studentObjInternal; weightedObjectiveScore += studentObjInternal * sW;

      perStudent.push({
        student: student,
        exam_count: items.length,
        student_penalty: studentPenalty,
        student_objective_share: studentObjVisible,
        same_day_double_pairs: studentSameDayPairs,
        consecutive_exam_days: maxRun,
        consecutive_exam_pairs: studentConsecPairs,
        study_gaps: studentGaps,
        difficulty_shortfalls: shortfalls,
        exams: examsDetail
      });
    });

    var conflicts = Object.keys(courseConflicts).sort().map(function (k) {
      var rec = courseConflicts[k];
      return {
        course_a: rec.a,
        course_b: rec.b,
        affected_students: rec.students.size,
        students: Array.from(rec.students).sort(),
        manual_override: !!rec.manual_override,
        same_day_forbidden: !!rec.same_day_forbidden
      };
    });

    var affectedByConf = new Set();
    var confStudentPairs = 0;
    conflicts.forEach(function (cf) {
      confStudentPairs += cf.affected_students;
      cf.students.forEach(function (s) { affectedByConf.add(s); });
    });

    perStudent.sort(function (a, b) {
      var a3 = a.consecutive_exam_days >= 3 ? 1 : 0;
      var b3 = b.consecutive_exam_days >= 3 ? 1 : 0;
      if (b3 !== a3) return b3 - a3;
      var pa = a.student_penalty || 0;
      var pb = b.student_penalty || 0;
      if (pb !== pa) return pb - pa;
      var sda = a.same_day_double_pairs || 0;
      var sdb = b.same_day_double_pairs || 0;
      if (sdb !== sda) return sdb - sda;
      if (b.consecutive_exam_pairs !== a.consecutive_exam_pairs) return b.consecutive_exam_pairs - a.consecutive_exam_pairs;
      if (b.difficulty_shortfalls.length !== a.difficulty_shortfalls.length) return b.difficulty_shortfalls.length - a.difficulty_shortfalls.length;
      return b.exam_count - a.exam_count;
    });

    // Attach competition-based stress rank (1 = most pressured) & easier-than count/percentage
    var totalEvalStuds = perStudent.length;
    for (var ri = 0; ri < totalEvalStuds; ri++) {
      var curSt = perStudent[ri];
      var rankNum = ri + 1;
      if (ri > 0) {
        var prevSt = perStudent[ri - 1];
        var sameTier = (
          (curSt.consecutive_exam_days >= 3) === (prevSt.consecutive_exam_days >= 3) &&
          (curSt.student_penalty || 0) === (prevSt.student_penalty || 0) &&
          (curSt.same_day_double_pairs || 0) === (prevSt.same_day_double_pairs || 0) &&
          curSt.consecutive_exam_pairs === prevSt.consecutive_exam_pairs &&
          curSt.difficulty_shortfalls.length === prevSt.difficulty_shortfalls.length &&
          curSt.exam_count === prevSt.exam_count
        );
        if (sameTier) rankNum = prevSt.stress_rank;
      }
      curSt.stress_rank = rankNum;
      curSt.total_evaluated_students = totalEvalStuds;
      curSt.more_pressured_count = rankNum - 1;
      curSt.more_pressured_pct = totalEvalStuds > 0 ? Math.round(((rankNum - 1) / totalEvalStuds) * 100) : 0;
    }

    var scheduledDaysList = Object.keys(dailyCourses).sort();
    var nonExamCount = Array.from(allRegCourses).filter(function (c) { return !requiredExam(c, examRequired); }).length;
    var hardC3Violated = (c3Mode === 'hard' && hardC3Violations > 0);
    var isValid = (
      conflicts.length === 0 &&
      missing.length === 0 &&
      daysExceedingCapacity.length === 0 &&
      titaniumViolations.length === 0 &&
      dateConstraintViolations.length === 0 &&
      !hardC3Violated
    );

    var worstInfo = computeWorstPossiblePenalty(registrations, difficulties, examRequired, targets, cTargets, { consecutive3Mode: c3Mode, fairnessMultiConsec: fairness, fairnessMode: fairnessMode, studentWeights: null, twoPeriodMode: twoPeriodActive, twoPeriodCap: twoPeriodCap, allowEasyMediumSameDay: allowEasyMediumSameDay, twoPeriodPenaltyMode: twoPeriodPenaltyMode, useVisibleScale: true });
    var wMax = worstInfo.worst_possible_penalty;
    var evalStudCnt = Object.keys(studentDates).length;
    var globalQualityIdx = wMax > 0
      ? Math.max(0, Math.min(100, Math.round((1 - (objectiveScore / wMax)) * 1000) / 10))
      : 100;
    var penaltyPerStudent = evalStudCnt > 0
      ? Math.round((objectiveScore / evalStudCnt) * 100) / 100
      : 0;
    var prepSatisfactionPct = totalNonFirstExams > 0
      ? Math.max(0, Math.min(100, Math.round(((totalNonFirstExams - difficultyShortfalls) / totalNonFirstExams) * 1000) / 10))
      : 100;

    return {
      valid: isValid,
      global_quality_index: globalQualityIdx,
      worst_possible_penalty: wMax,
      penalty_per_student: penaltyPerStudent,
      prep_satisfaction_pct: prepSatisfactionPct,
      hard_c3_violations: hardC3Violations,
      hard_c3_violated: hardC3Violated,
      consecutive_3_mode_applied: c3Mode,
      fairness_multi_consec_applied: fairness,
      fairness_mode_applied: fairnessMode,
      titanium_violations: titaniumViolations,
      date_constraint_violations: dateConstraintViolations,
      course_count: allExamCourses.length,
      scheduled_course_count: Object.keys(parsedIso).length,
      non_exam_course_count: nonExamCount,
      unknown_scheduled_courses: unknownCourses,
      scheduled_days: scheduledDaysList.length,
      start_date: scheduledDaysList.length ? scheduledDaysList[0] : null,
      end_date: scheduledDaysList.length ? scheduledDaysList[scheduledDaysList.length - 1] : null,
      conflict_pair_count: conflicts.length,
      conflicting_student_course_pairs: confStudentPairs,
      students_affected_by_conflicts: affectedByConf.size,
      consecutive_student_count: studentsConsecutive.size,
      students_with_multi_consecutive_pairs: studentsMultiConsec.size,
      students_with_3plus_consecutive_days: students3Day.size,
      consecutive_exam_pair_count: consecutivePairs,
      average_full_study_days_between_exams: totalGapCount ? (totalGapSum / totalGapCount) : null,
      study_gap_histogram: gapHistogram,
      difficulty_preparation_shortfalls: difficultyShortfalls,
      missing_course_registrations: missing,
      conflicts: conflicts,
      worst_student_cases: perStudent.slice(0, 20),
      all_student_cases: perStudent,
      student_count_evaluated: Object.keys(studentDates).length,
      non_study_holidays_applied: nonStudyList,
      objective_score: objectiveScore,
      internal_objective_score: internalObjectiveScore,
      weighted_objective_score: weightedObjectiveScore,
      two_period_cap_applied: twoPeriodCap,
      two_period_penalty_mode_applied: twoPeriodPenaltyMode,
      course_student_counts: courseStudentCounts,
      two_period_mode_applied: twoPeriodActive,
      same_day_double_exam_students: sameDayDoubleStudents.size,
      same_day_double_exam_pairs: sameDayDoublePairs,
      slot_student_loads: slotStudentLoads,
      daily_student_loads: dailyStudentLoads,
      max_daily_students: maxDailyStudents,
      max_students_per_day_limit: capLimit,
      days_exceeding_capacity: daysExceedingCapacity,
      difficulty_targets_applied: targets,
      course_targets_applied: cTargets
    };
  }

  var CoreAPI = {
    DEFAULT_DIFFICULTY_TARGETS: DEFAULT_DIFFICULTY_TARGETS,
    isoToOrdinal: isoToOrdinal,
    ordinalToIso: ordinalToIso,
    ordinalPyWeekday: ordinalPyWeekday,
    normalizeDifficultyTargets: normalizeDifficultyTargets,
    normalizeCourseTargets: normalizeCourseTargets,
    resolveCourseTarget: resolveCourseTarget,
    defaultExamRequired: defaultExamRequired,
    requiredExam: requiredExam,
    effectiveStudyGapOrd: effectiveStudyGapOrd,
    effectiveStudyGap: effectiveStudyGap,
    pairKey: pairKey,
    parseSlotToken: parseSlotToken,
    normalizeTwoPeriodCap: normalizeTwoPeriodCap,
    normalizeTwoPeriodPenaltyMode: normalizeTwoPeriodPenaltyMode,
    sameDayPairPolicy: sameDayPairPolicy,
    pairGapPenalty: pairGapPenalty,
    multiConsecPenalty: multiConsecPenalty,
    resolveStudentWeight: resolveStudentWeight,
    computeWorstPossiblePenalty: computeWorstPossiblePenalty,
    buildConflicts: buildConflicts,
    eligibleDates: eligibleDates,
    eligibleDatesHorizon: eligibleDatesHorizon,
    applyManualConflictOverrides: applyManualConflictOverrides,
    validateTitaniumLinks: validateTitaniumLinks,
    scheduleSimilarity: scheduleSimilarity,
    evaluateSchedule: evaluateSchedule
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CoreAPI;
  }
  if (global) {
    global.Core = CoreAPI;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
