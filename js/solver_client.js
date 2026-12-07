(function (global) {
  'use strict';

  var activeWorkers = [];
  var activeWorkerUrl = null;
  var userStopRequested = false;
  var globalWatchdogTimer = null;
  var globalForceTimer = null;
  var AUTOSAVE_STORAGE_KEY = 'smart_scheduler_autosave_v2';
  var liveSnapshotState = null;

  function isEnUI() {
    return typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en';
  }
  function trSc(ar, en) {
    return isEnUI() ? en : ar;
  }

  function cleanupWorkers() {
    for (var i = 0; i < activeWorkers.length; i++) {
      try { activeWorkers[i].worker.terminate(); } catch (_) {}
    }
    activeWorkers = [];
    userStopRequested = false;
    if (globalWatchdogTimer) { clearTimeout(globalWatchdogTimer); globalWatchdogTimer = null; }
    if (globalForceTimer) { clearTimeout(globalForceTimer); globalForceTimer = null; }
    liveSnapshotState = null;
    if (activeWorkerUrl) {
      try { URL.revokeObjectURL(activeWorkerUrl); } catch (_) {}
      activeWorkerUrl = null;
    }
  }

  function findMinSpanDSATUR(numGroups, adjList, groupStudentCount, maxCap, maxDays) {
    if (numGroups === 0) return 0;
    var bestSpan = maxDays;
    var seed = 42;
    function nextRand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    for (var trial = 0; trial < 40; trial++) {
      var assign = new Int32Array(numGroups).fill(-1);
      var dayLoads = new Int32Array(maxDays);
      var sat = new Int32Array(numGroups);
      var usedMask = new Array(numGroups);
      for (var i = 0; i < numGroups; i++) usedMask[i] = new Set();
      var placed = new Uint8Array(numGroups);
      var maxUsed = -1;
      var ok = true;

      for (var step = 0; step < numGroups; step++) {
        var bestG = -1, bestKey = -1e18;
        for (var g = 0; g < numGroups; g++) {
          if (placed[g]) continue;
          var key = sat[g] * 10000 + adjList[g].length * 50 + (trial === 0 ? 0 : nextRand() * 30);
          if (key > bestKey) { bestKey = key; bestG = g; }
        }
        var chosen = -1;
        var gStud = groupStudentCount[bestG];
        for (var d = 0; d < bestSpan; d++) {
          if (usedMask[bestG].has(d)) continue;
          if (maxCap > 0 && dayLoads[d] + gStud > maxCap) continue;
          chosen = d;
          break;
        }
        if (chosen === -1) { ok = false; break; }
        assign[bestG] = chosen;
        placed[bestG] = 1;
        dayLoads[chosen] += gStud;
        if (chosen > maxUsed) maxUsed = chosen;
        var nbs = adjList[bestG];
        for (var k = 0; k < nbs.length; k++) {
          var nb = nbs[k];
          if (!usedMask[nb].has(chosen)) {
            usedMask[nb].add(chosen);
            sat[nb]++;
          }
        }
      }
      if (ok && maxUsed + 1 < bestSpan) {
        bestSpan = maxUsed + 1;
      }
    }
    return bestSpan;
  }

  // Greedy maximal clique finder — every clique found is a MATHEMATICALLY PROVEN lower bound on days!
  function findProvenCliqueSize(numGroups, adjList) {
    if (numGroups === 0) return 0;
    var adjSets = adjList.map(function (a) { return new Set(a); });
    var order = [];
    for (var i = 0; i < numGroups; i++) order.push(i);
    order.sort(function (a, b) { return adjList[b].length - adjList[a].length; });

    var bestClique = 1;
    var starts = Math.min(numGroups, 35);
    for (var s = 0; s < starts; s++) {
      var u = order[s];
      if (adjList[u].length + 1 <= bestClique) break;
      var clique = [u];
      var cands = adjList[u].slice().sort(function (a, b) { return adjList[b].length - adjList[a].length; });
      for (var j = 0; j < cands.length; j++) {
        var v = cands[j];
        var fits = true;
        for (var c = 0; c < clique.length; c++) {
          if (!adjSets[v].has(clique[c])) { fits = false; break; }
        }
        if (fits) clique.push(v);
      }
      if (clique.length > bestClique) bestClique = clique.length;
    }
    return bestClique;
  }

  function prepareProblemPayload(params, CoreRef) {
    var Core = CoreRef || global.Core;
    var registrations = params.registrations || {};
    var mode = params.mode || 'auto';
    var startDate = params.start_date;
    var endDate = params.end_date;
    var maxHorizon = Number(params.max_horizon_days) || 60;
    var blockedWeekdays = params.blocked_weekdays || [4];
    var regularHolidays = params.holidays || [];
    var nonStudyHolidays = params.non_study_holidays || [];
    var allHolidays = regularHolidays.concat(nonStudyHolidays);
    var examRequired = params.exam_required || {};
    var difficulties = params.difficulties || {};
    var targets = Core.normalizeDifficultyTargets(params.difficulty_targets);
    var cTargets = Core.normalizeCourseTargets(params.course_targets);
    var manualOverrides = params.manual_overrides || [];
    var titaniumLinks = params.titanium_links || [];
    var courseDateConstraints = Array.isArray(params.course_date_constraints) ? params.course_date_constraints : [];
    var twoPeriodMode = !!params.two_period_mode;
    var allowEasyMediumSameDay = !!(twoPeriodMode && params.allow_easy_medium_same_day);
    var twoPeriodCap = Core.normalizeTwoPeriodCap(params.two_period_cap, allowEasyMediumSameDay);
    var twoPeriodPenaltyMode = Core.normalizeTwoPeriodPenaltyMode(params.two_period_penalty_mode);
    var slotsPerDay = twoPeriodMode ? 2 : 1;
    var timeLimitSec = (params.time_limit_seconds === null || params.time_limit_seconds === undefined || params.time_limit_seconds <= 0)
      ? null : Math.max(1, Number(params.time_limit_seconds));
    var c3Mode = params.consecutive_3_mode || 'hard';
    var fairness = params.fairness_multi_consec !== false;
    var fairnessMode = (params.fairness_mode === 'progressive') ? 'progressive' : 'standard';
    var studentWeights = (params.student_weights && typeof params.student_weights === 'object') ? params.student_weights : null;
    function getSW(sid) {
      return (typeof Core.resolveStudentWeight === 'function') ? Core.resolveStudentWeight(sid, studentWeights) : 1;
    }
    var extraSpanDays = Math.max(0, Math.min(30, Number(params.extra_span_days) || 0));
    var maxCap = (params.max_students_per_day && Number(params.max_students_per_day) > 0) ? Math.floor(Number(params.max_students_per_day)) : null;
    var initialSchedule = params.initial_schedule || null;
    var maxSolutions = Math.max(1, Math.min(4, Math.floor(Number(params.max_solutions) || 1)));
    var baseSeed = (params.seed !== undefined && params.seed !== null && params.seed !== '')
      ? (Number(params.seed) >>> 0)
      : ((Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0);

    var availDates;
    if (mode === 'fixed') {
      if (!endDate) throw new Error(trSc('يجب تحديد تاريخ النهاية في وضع الفترة الثابتة', 'End date is required in Fixed Date Range mode.'));
      availDates = Core.eligibleDates(startDate, endDate, blockedWeekdays, allHolidays);
    } else {
      availDates = Core.eligibleDatesHorizon(startDate, maxHorizon, blockedWeekdays, allHolidays).dates;
    }

    var built = Core.buildConflicts(registrations, examRequired);
    var writtenCourses = built.courses.filter(function (c) { return Core.requiredExam(c, examRequired); }).sort();
    var ovRes = Core.applyManualConflictOverrides(built.pairs, manualOverrides);
    var validLinks = Core.validateTitaniumLinks(titaniumLinks, ovRes.pairSet, new Set(writtenCourses));

    if (!writtenCourses.length) {
      return {
        earlyResult: {
          status: 'OPTIMAL_OBJECTIVE',
          span_status: mode === 'fixed' ? 'FIXED_RANGE' : 'PROVEN_MIN_SPAN',
          termination_reason: 'ZERO_PENALTY_REACHED',
          proven_optimal: true,
          mode: mode,
          seed_used: baseSeed,
          message: trSc('لا توجد مواد تتطلب امتحانًا تحريريًا؛ لا حاجة لجدولة أيام امتحانات.', 'No courses require a written exam; no exam days need to be scheduled.'),
          eligible_date_count: availDates.length,
          eligible_dates: availDates,
          difficulty_targets_applied: targets,
          course_targets_applied: cTargets,
          solutions: [],
          manual_override_audit: ovRes.audit
        }
      };
    }

    if (!availDates.length) {
      return {
        earlyResult: {
          status: 'INFEASIBLE',
          span_status: mode === 'fixed' ? 'FIXED_RANGE' : 'HEURISTIC_MIN_SPAN',
          termination_reason: 'PROVEN_INFEASIBLE',
          proven_optimal: false,
          mode: mode,
          seed_used: baseSeed,
          message: trSc('لا توجد أيام امتحانات متاحة ضمن إعدادات التقويم الحالية (استحالة مثبتة).', 'No eligible exam days available under current calendar settings (proven infeasible).'),
          eligible_date_count: 0,
          eligible_dates: [],
          difficulty_targets_applied: targets,
          course_targets_applied: cTargets,
          solutions: [],
          manual_override_audit: ovRes.audit
        }
      };
    }

    var groups = [];
    var courseToGroup = {};
    validLinks.forEach(function (link) {
      var gid = groups.length;
      groups.push(link);
      link.forEach(function (c) { courseToGroup[c] = gid; });
    });
    writtenCourses.forEach(function (c) {
      if (courseToGroup[c] === undefined) {
        var gid = groups.length;
        groups.push([c]);
        courseToGroup[c] = gid;
      }
    });

    var courseTargetMap = {};
    writtenCourses.forEach(function (c) {
      courseTargetMap[c] = Core.resolveCourseTarget(c, difficulties, targets, cTargets);
    });

    var courseEnrollCnt = {};
    var studentWrittenList = {};
    Object.keys(registrations).forEach(function (s) {
      var uniq = Array.from(new Set((registrations[s] || []).map(function (c) { return String(c || '').trim(); }).filter(function (c) {
        return c && Core.requiredExam(c, examRequired);
      }))).sort();
      studentWrittenList[s] = uniq;
      uniq.forEach(function (c) { courseEnrollCnt[c] = (courseEnrollCnt[c] || 0) + 1; });
    });

    var groupStudentCount = groups.map(function (grp) {
      return grp.reduce(function (acc, c) { return acc + (courseEnrollCnt[c] || 0); }, 0);
    });

    if (maxCap !== null) {
      for (var gCheck = 0; gCheck < groups.length; gCheck++) {
        if (groupStudentCount[gCheck] > maxCap) {
          return {
            earlyResult: {
              status: 'INFEASIBLE',
              span_status: mode === 'fixed' ? 'FIXED_RANGE' : 'HEURISTIC_MIN_SPAN',
              termination_reason: 'PROVEN_INFEASIBLE',
              proven_optimal: false,
              mode: mode,
              seed_used: baseSeed,
              message: trSc('المادة/المجموعة (' + groups[gCheck].join(' + ') + ') بها ' + groupStudentCount[gCheck] + ' طالبًا، وهو أكبر من الحد الأقصى المحدد لليوم الواحد (' + maxCap + ' طالبًا) — استحالة مثبتة.', 'Course/Group (' + groups[gCheck].join(' + ') + ') has ' + groupStudentCount[gCheck] + ' students, exceeding the daily capacity limit (' + maxCap + ') — proven infeasible.'),
              eligible_date_count: availDates.length,
              eligible_dates: availDates,
              difficulty_targets_applied: targets,
              course_targets_applied: cTargets,
              solutions: [],
              manual_override_audit: ovRes.audit
            }
          };
        }
      }
    }

    var groupIsEasy = groups.map(function (grp) {
      return grp.every(function (c) { return String(difficulties[c] || 'medium').toLowerCase() === 'easy'; }) ? 1 : 0;
    });
    var groupTarget = groups.map(function (grp) {
      var bestT = 0;
      grp.forEach(function (c) {
        var t = courseTargetMap[c] || 0;
        if (t > bestT) bestT = t;
      });
      return bestT;
    });

    // 1. Hard conflict edges strictly from ovRes.finalPairs (respecting manual add/remove overrides)
    var confEdgeSet = new Set();
    var confEdges = [];
    var sameDayEdgeSet = new Set();
    var sameDayEdges = [];
    var adjList = groups.map(function () { return []; });
    ovRes.finalPairs.forEach(function (p) {
      var a = p[0], b = p[1];
      if (courseToGroup[a] !== undefined && courseToGroup[b] !== undefined) {
        var ga = courseToGroup[a], gb = courseToGroup[b];
        if (ga !== gb) {
          var e0 = ga < gb ? ga : gb;
          var e1 = ga < gb ? gb : ga;
          var k = e0 + ',' + e1;
          if (!confEdgeSet.has(k)) {
            confEdgeSet.add(k);
            confEdges.push([e0, e1]);
            adjList[e0].push(e1);
            adjList[e1].push(e0);
          }
          if (twoPeriodMode && !sameDayEdgeSet.has(k)) {
            var pol = Core.sameDayPairPolicy(difficulties[a], difficulties[b], twoPeriodCap, twoPeriodPenaltyMode);
            if (!pol.allowed) {
              sameDayEdgeSet.add(k);
              sameDayEdges.push([e0, e1]);
            }
          }
        }
      }
    });

    // Proven clique check (accounts for 2 slots/day when twoPeriodMode is enabled)
    var numGroups = groups.length;
    var cliqueSize = findProvenCliqueSize(numGroups, adjList);
    if (cliqueSize > availDates.length * slotsPerDay) {
      return {
        earlyResult: {
          status: 'INFEASIBLE',
          span_status: mode === 'fixed' ? 'FIXED_RANGE' : 'PROVEN_MIN_SPAN',
          termination_reason: 'PROVEN_INFEASIBLE',
          proven_optimal: false,
          mode: mode,
          seed_used: baseSeed,
          proven_clique_size: cliqueSize,
          message: trSc('توجد مجموعة متشابكة من ' + cliqueSize + ' مواد متعارضة كلها مع بعضها (Clique)، بينما عدد أيام الامتحانات المتاحة هو ' + availDates.length + ' فقط — استحالة مثبتة رياضيًا.', 'Found a mutually conflicting clique of ' + cliqueSize + ' courses while only ' + availDates.length + ' eligible days are available — mathematically infeasible.'),
          eligible_date_count: availDates.length,
          eligible_dates: availDates,
          difficulty_targets_applied: targets,
          course_targets_applied: cTargets,
          solutions: [],
          manual_override_audit: ovRes.audit
        }
      };
    }

    // 2. Exact directional quadratic-shortfall penalty edges for gaps 0..6 (100% parity with Core.pairGapPenalty for targets 0..7!)
    var penMap = {}; // "e0,e1" -> [e0, e1, f0..f6, r0..r6]
    Object.keys(studentWrittenList).forEach(function (s) {
      var enr = studentWrittenList[s];
      var sW = getSW(s);
      for (var i = 0; i < enr.length; i++) {
        var c1 = enr[i], g1 = courseToGroup[c1], t1 = courseTargetMap[c1];
        if (g1 === undefined) continue;
        for (var j = i + 1; j < enr.length; j++) {
          var c2 = enr[j], g2 = courseToGroup[c2], t2 = courseTargetMap[c2];
          if (g2 === undefined || g1 === g2) continue;
          var e0 = g1 < g2 ? g1 : g2;
          var e1 = g1 < g2 ? g2 : g1;
          var tFwd = g1 < g2 ? t2 : t1; // target when d(e0) < d(e1)
          var tRev = g1 < g2 ? t1 : t2; // target when d(e1) < d(e0)
          var k = e0 + ',' + e1;
          var rec = penMap[k];
          if (!rec) {
            rec = [e0, e1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
            penMap[k] = rec;
          }
          for (var gGap = 0; gGap <= 6; gGap++) {
            rec[2 + gGap] += Core.pairGapPenalty(gGap, tFwd) * sW;
            rec[9 + gGap] += Core.pairGapPenalty(gGap, tRev) * sW;
          }
          if (twoPeriodMode) {
            var sdPol = Core.sameDayPairPolicy(difficulties[c1], difficulties[c2], twoPeriodCap, twoPeriodPenaltyMode);
            if (sdPol.allowed) rec[16] += sdPol.penalty * sW;
          }
        }
      }
    });
    var penEdges = Object.keys(penMap).sort().map(function (k) { return penMap[k]; });

    // Determine activeNumDays & span_status
    var activeNumDays = availDates.length;
    var spanStatus = 'FIXED_RANGE';
    var minSpanFound = null;
    if (mode === 'auto') {
      var minSlotsFound = findMinSpanDSATUR(numGroups, adjList, groupStudentCount, maxCap || 0, availDates.length * slotsPerDay);
      minSpanFound = twoPeriodMode ? Math.ceil(minSlotsFound / 2) : minSlotsFound;
      activeNumDays = Math.min(availDates.length, minSpanFound + extraSpanDays);
      spanStatus = (!twoPeriodMode && minSpanFound === cliqueSize && extraSpanDays === 0) ? 'PROVEN_MIN_SPAN' : 'HEURISTIC_MIN_SPAN';
      if (initialSchedule) {
        var availIdx = {};
        availDates.forEach(function (d, idx) { availIdx[d] = idx; });
        var maxInit = -1;
        writtenCourses.forEach(function (c) {
          var rawIso = initialSchedule[c];
          var iso = rawIso ? String(rawIso).split('|')[0] : null;
          if (iso && availIdx[iso] !== undefined && availIdx[iso] > maxInit) maxInit = availIdx[iso];
        });
        if (maxInit >= activeNumDays) activeNumDays = maxInit + 1;
      }
      extraSpanDays = Math.max(0, activeNumDays - minSpanFound);
    }

    var activeDates = availDates.slice(0, activeNumDays);
    var activeOrds = activeDates.map(Core.isoToOrdinal);
    var nonStudyOrds = nonStudyHolidays.map(Core.isoToOrdinal);
    var activeSlots = [];
    if (twoPeriodMode) {
      for (var diS = 0; diS < activeNumDays; diS++) {
        activeSlots.push(activeDates[diS] + '|1');
        activeSlots.push(activeDates[diS] + '|2');
      }
    } else {
      activeSlots = activeDates.slice();
    }
    var numSlots = activeSlots.length;

    // Build allowedDayMask from courseDateConstraints (zero overhead when empty)
    var allowedDayMask = null;
    var activeConstraints = courseDateConstraints.filter(function (dc) {
      return dc && dc.course && courseToGroup[dc.course] !== undefined && (
        (dc.type === 'pin' && dc.date) ||
        (dc.type === 'range' && (dc.min_date || dc.max_date))
      );
    });
    if (activeConstraints.length) {
      allowedDayMask = new Array(numGroups * numSlots).fill(1);
      activeConstraints.forEach(function (dc) {
        var gid = courseToGroup[dc.course];
        var off = gid * numSlots;
        for (var s = 0; s < numSlots; s++) {
          var iso = activeDates[twoPeriodMode ? (s >> 1) : s];
          if (dc.type === 'pin') {
            if (iso !== dc.date) allowedDayMask[off + s] = 0;
          } else if (dc.type === 'range') {
            if ((dc.min_date && iso < dc.min_date) || (dc.max_date && iso > dc.max_date)) {
              allowedDayMask[off + s] = 0;
            }
          }
        }
      });
      var blockedGroups = [];
      var pinnedCalDayByGroup = {};
      for (var gg = 0; gg < numGroups; gg++) {
        var offG = gg * numSlots;
        var allowedCalDays = new Set();
        for (var ss = 0; ss < numSlots; ss++) {
          if (allowedDayMask[offG + ss]) allowedCalDays.add(twoPeriodMode ? (ss >> 1) : ss);
        }
        if (allowedCalDays.size === 0) blockedGroups.push(groups[gg].join(' + '));
        else if (allowedCalDays.size === 1) pinnedCalDayByGroup[gg] = Array.from(allowedCalDays)[0];
      }
      if (blockedGroups.length) {
        return {
          earlyResult: {
            status: 'INFEASIBLE',
            span_status: mode === 'fixed' ? 'FIXED_RANGE' : spanStatus,
            termination_reason: 'PROVEN_INFEASIBLE',
            proven_optimal: false,
            mode: mode,
            seed_used: baseSeed,
            message: trSc(
              'استحالة مثبتة: قيود الأيام المحددة لا تترك أي يوم امتحان متاح للمواد التالية: ' + blockedGroups.slice(0, 4).join('، ') + ' (تأكد أن اليوم المختار يقع ضمن التقويم وليس إجازة).',
              'Proven infeasible: course date constraints leave 0 eligible exam days for: ' + blockedGroups.slice(0, 4).join(', ') + ' (check calendar range & holidays).'
            ),
            eligible_date_count: activeNumDays,
            eligible_dates: activeDates,
            difficulty_targets_applied: targets,
            course_targets_applied: cTargets,
            solutions: [],
            manual_override_audit: ovRes.audit
          }
        };
      }
      var checkPinEdges = twoPeriodMode ? sameDayEdges : confEdges;
      for (var ce = 0; ce < checkPinEdges.length; ce++) {
        var ga = checkPinEdges[ce][0], gb = checkPinEdges[ce][1];
        if (pinnedCalDayByGroup[ga] !== undefined && pinnedCalDayByGroup[gb] !== undefined && pinnedCalDayByGroup[ga] === pinnedCalDayByGroup[gb]) {
          var clashDate = activeDates[pinnedCalDayByGroup[ga]];
          return {
            earlyResult: {
              status: 'INFEASIBLE',
              span_status: mode === 'fixed' ? 'FIXED_RANGE' : spanStatus,
              termination_reason: 'PROVEN_INFEASIBLE',
              proven_optimal: false,
              mode: mode,
              seed_used: baseSeed,
              message: trSc(
                'استحالة مثبتة: تعارض بين قيود التثبيت — المادتان المتعارضتان «' + groups[ga].join(' + ') + '» و«' + groups[gb].join(' + ') + '» مثبتتان في نفس اليوم (' + clashDate + ').',
                'Proven infeasible: conflicting courses "' + groups[ga].join(' + ') + '" and "' + groups[gb].join(' + ') + '" are both pinned to the same day (' + clashDate + ').'
              ),
              eligible_date_count: activeNumDays,
              eligible_dates: activeDates,
              difficulty_targets_applied: targets,
              course_targets_applied: cTargets,
              solutions: [],
              manual_override_audit: ovRes.audit
            }
          };
        }
      }
    }

    var gapMat = new Array(numSlots * numSlots).fill(0);
    for (var s0 = 0; s0 < numSlots; s0++) {
      var c0 = twoPeriodMode ? (s0 >> 1) : s0;
      for (var s1 = 0; s1 < numSlots; s1++) {
        var c1 = twoPeriodMode ? (s1 >> 1) : s1;
        if (s0 === s1) gapMat[s0 * numSlots + s1] = -1;
        else if (c0 === c1) gapMat[s0 * numSlots + s1] = -2;
        else if (c1 > c0) gapMat[s0 * numSlots + s1] = Core.effectiveStudyGapOrd(activeOrds[c0], activeOrds[c1], nonStudyOrds);
        else gapMat[s0 * numSlots + s1] = Core.effectiveStudyGapOrd(activeOrds[c1], activeOrds[c0], nonStudyOrds);
      }
    }
    var dayRestBonus = [];
    for (var di = 0; di < activeNumDays; di++) {
      var rb = (di === 0) ? 5 : Core.effectiveStudyGapOrd(activeOrds[di - 1], activeOrds[di], nonStudyOrds);
      dayRestBonus.push(rb);
      if (twoPeriodMode) dayRestBonus.push(rb);
    }

    // Student patterns keyed by (unique sorted groups + actual courseCount) for 100% fairness parity
    var patMap = {};
    Object.keys(studentWrittenList).forEach(function (s) {
      var enr = studentWrittenList[s];
      var gs = Array.from(new Set(enr.map(function (c) { return courseToGroup[c]; }).filter(function (x) { return x !== undefined; }))).sort(function (a, b) { return a - b; });
      if (gs.length >= 3) {
        var cCnt = enr.length;
        var k = cCnt + '|' + gs.join(',');
        if (!patMap[k]) patMap[k] = { enr: gs, courseCount: cCnt, mult: 0, rawCount: 0 };
        patMap[k].mult += getSW(s);
        patMap[k].rawCount += 1;
      }
    });
    var studentPatterns = Object.keys(patMap).map(function (k) { return patMap[k]; });

    // Warm start mapping (supports normalized course names + partial warm start!)
    var warmStartAssign = null;
    var warmMatched = 0;
    var warmWarnings = [];
    if (initialSchedule) {
      var normSched = {};
      Object.keys(initialSchedule).forEach(function (k) {
        var nk = String(k || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
        if (nk && initialSchedule[k]) {
          var rv = String(initialSchedule[k]).trim();
          normSched[nk] = /^\d{4}-\d{2}-\d{2}\|[12]$/.test(rv) ? rv : rv.slice(0, 10);
        }
      });
      var dToIdx = {};
      activeSlots.forEach(function (sTok, i) { dToIdx[sTok] = i; });
      var tmpA = new Array(numGroups).fill(-1);
      var outOfRange = [];
      var unmatched = [];
      for (var g = 0; g < numGroups; g++) {
        var matchedThis = false;
        for (var ci = 0; ci < groups[g].length; ci++) {
          var cn = groups[g][ci];
          var cnNorm = String(cn || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
          var rawIso = initialSchedule[cn] || normSched[cnNorm];
          var iso = rawIso ? String(rawIso).trim() : '';
          if (iso) {
            if (twoPeriodMode && iso.indexOf('|') < 0) iso = iso.slice(0, 10) + '|1';
            else if (!twoPeriodMode && iso.indexOf('|') >= 0) iso = iso.split('|')[0];
            if (dToIdx[iso] !== undefined) {
              var diWarm = dToIdx[iso];
              if (allowedDayMask && !allowedDayMask[g * numSlots + diWarm]) {
                outOfRange.push(cn + ' (' + iso + ' — قيد يوم)');
                matchedThis = true;
                break;
              }
              tmpA[g] = diWarm;
              warmMatched++;
              matchedThis = true;
              break;
            } else {
              outOfRange.push(cn + ' (' + iso + ')');
              matchedThis = true;
              break;
            }
          }
        }
        if (!matchedThis) unmatched.push(groups[g].join(' + '));
      }
      if (outOfRange.length) {
        warmWarnings.push(trSc('بعض مواد الجدول المبدئي تقع خارج أيام التقويم المتاحة حاليًا (' + outOfRange.slice(0, 4).join('، ') + (outOfRange.length > 4 ? ' ...' : '') + ') — تأكد من مطابقة تاريخ البداية والنهاية والإجازات مع الجدول المرفوع.', 'Some warm-start courses fall outside the currently eligible calendar dates (' + outOfRange.slice(0, 4).join(', ') + (outOfRange.length > 4 ? ' ...' : '') + ') — check start/end dates and holidays.'));
      }
      if (unmatched.length) {
        warmWarnings.push(trSc('لم يتم العثور على تاريخ لـ ' + unmatched.length + ' مجموعة في الجدول المبدئي (' + unmatched.slice(0, 4).join('، ') + (unmatched.length > 4 ? ' ...' : '') + ').', 'No date found for ' + unmatched.length + ' group(s) in the warm-start schedule (' + unmatched.slice(0, 4).join(', ') + (unmatched.length > 4 ? ' ...' : '') + ').'));
      }
      if (warmMatched >= Math.ceil(numGroups * 0.5)) {
        warmStartAssign = tmpA;
      } else {
        warmWarnings.push(trSc('تم تجاهل الجدول المبدئي لأن عدد المواد المتطابقة (' + warmMatched + '/' + numGroups + ') أقل من 50%.', 'Warm-start schedule ignored because matched courses (' + warmMatched + '/' + numGroups + ') are below 50%.'));
      }
    }

    var worstInfo = Core.computeWorstPossiblePenalty(registrations, difficulties, examRequired, targets, cTargets, { consecutive3Mode: c3Mode, fairnessMultiConsec: fairness, fairnessMode: fairnessMode, studentWeights: studentWeights, twoPeriodMode: twoPeriodMode, twoPeriodCap: twoPeriodCap, allowEasyMediumSameDay: allowEasyMediumSameDay, twoPeriodPenaltyMode: twoPeriodPenaltyMode, useVisibleScale: false });

    return {
      earlyResult: null,
      meta: {
        mode: mode,
        spanStatus: spanStatus,
        cliqueSize: cliqueSize,
        minSpanFound: minSpanFound,
        extraSpanDays: extraSpanDays,
        activeNumDays: activeNumDays,
        activeDates: activeDates,
        activeSlots: activeSlots,
        twoPeriodMode: twoPeriodMode,
        allowEasyMediumSameDay: allowEasyMediumSameDay,
        twoPeriodCap: twoPeriodCap,
        twoPeriodPenaltyMode: twoPeriodPenaltyMode,
        groups: groups,
        groupStudentCount: groupStudentCount,
        adjList: adjList,
        targets: targets,
        cTargets: cTargets,
        maxCap: maxCap,
        c3Mode: c3Mode,
        fairness: fairness,
        fairnessMode: fairnessMode,
        studentWeights: studentWeights,
        nonStudyHolidays: nonStudyHolidays,
        registrations: registrations,
        difficulties: difficulties,
        examRequired: examRequired,
        manualOverrides: manualOverrides,
        validLinks: validLinks,
        courseDateConstraints: activeConstraints,
        ovAudit: ovRes.audit,
        warmMatched: warmMatched,
        warmWarnings: warmWarnings,
        maxSolutions: maxSolutions,
        baseSeed: baseSeed
      },
      workerPayload: {
        numGroups: numGroups,
        numDays: numSlots,
        slotsPerDay: slotsPerDay,
        hardTarget: targets.hard !== undefined ? targets.hard : 3,
        groupIsEasy: groupIsEasy,
        sameDayEdges: sameDayEdges,
        groupTarget: groupTarget,
        groupStudentCount: groupStudentCount,
        maxStudentsPerDay: maxCap || 0,
        fairnessMultiConsec: fairness,
        fairnessMode: fairnessMode,
        consecutive3Mode: c3Mode,
        autoStopPlateauSeconds: params.auto_stop_plateau_seconds || 0,
        timeLimitSeconds: timeLimitSec,
        dayRestBonus: dayRestBonus,
        gapMat: gapMat,
        confEdges: confEdges,
        penEdges: penEdges,
        studentPatterns: studentPatterns,
        warmStartAssign: warmStartAssign,
        allowedDayMask: allowedDayMask,
        worstPossiblePenalty: worstInfo.worst_possible_penalty,
        evaluatedStudentCount: worstInfo.evaluated_student_count,
        seed: baseSeed,
        lang: isEnUI() ? 'en' : 'ar'
      }
    };
  }

  function consolidatePeriods(assignArr, numCalDays, adjList, groupStudentCount, maxCap) {
    if (!assignArr || !assignArr.length) return assignArr;
    var out = assignArr.slice();
    var confSets = (adjList || []).map(function (nbs) { return new Set(nbs || []); });
    for (var d = 0; d < numCalDays; d++) {
      var s1 = d * 2;
      var s2 = d * 2 + 1;
      var p1Groups = [];
      var p2Groups = [];
      var p1Load = 0;
      for (var g = 0; g < out.length; g++) {
        if (out[g] === s1) {
          p1Groups.push(g);
          p1Load += (groupStudentCount && groupStudentCount[g]) ? groupStudentCount[g] : 0;
        } else if (out[g] === s2) {
          p2Groups.push(g);
        }
      }
      if (!p2Groups.length) continue;
      // Sort P2 groups by student count descending so largest non-conflicting groups pack into P1 cleanly
      p2Groups.sort(function (a, b) {
        var sa = (groupStudentCount && groupStudentCount[a]) ? groupStudentCount[a] : 0;
        var sb = (groupStudentCount && groupStudentCount[b]) ? groupStudentCount[b] : 0;
        return sb - sa;
      });
      for (var i = 0; i < p2Groups.length; i++) {
        var gp = p2Groups[i];
        var gLoad = (groupStudentCount && groupStudentCount[gp]) ? groupStudentCount[gp] : 0;
        if (maxCap && maxCap > 0 && (p1Load + gLoad) > maxCap) continue;
        var hasConf = false;
        var cSet = confSets[gp];
        for (var j = 0; j < p1Groups.length; j++) {
          if (cSet && cSet.has(p1Groups[j])) { hasConf = true; break; }
        }
        if (!hasConf) {
          out[gp] = s1;
          p1Groups.push(gp);
          p1Load += gLoad;
        }
      }
    }
    return out;
  }

  function assignToScheduleObj(assignArr, groups, activeSlots) {
    var sched = {};
    var byDate = {};
    var bySlot = {};
    for (var g = 0; g < groups.length; g++) {
      var tok = activeSlots[assignArr[g]];
      var iso = String(tok || '').split('|')[0];
      if (!byDate[iso]) byDate[iso] = [];
      if (!bySlot[tok]) bySlot[tok] = [];
      groups[g].forEach(function (c) {
        sched[c] = tok;
        byDate[iso].push(c);
        bySlot[tok].push(c);
      });
    }
    Object.keys(byDate).forEach(function (d) { byDate[d].sort(); });
    Object.keys(bySlot).forEach(function (s) { bySlot[s].sort(); });
    return { schedule: sched, by_date: byDate, by_slot: bySlot };
  }

  function startScheduleSearch(params, onProgress, onComplete, onError) {
    cleanupWorkers();
    var Core = global.Core;
    try {
      var prep = prepareProblemPayload(params, Core);
      if (prep.earlyResult) {
        onComplete(prep.earlyResult);
        return;
      }
      var meta = prep.meta;
      var basePayload = prep.workerPayload;
      var reqSolutions = meta.maxSolutions; // 1..4
      var hwCap = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency)
        ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2) || 1))
        : 2;
      var maxConcurrent = params.parallel_workers
        ? Math.max(1, Math.min(4, Math.floor(Number(params.parallel_workers))))
        : hwCap;
      // Always utilize all parallel workers even when requesting 1 solution; diversify independently when requesting 2..4
      var numWorkers = Math.max(reqSolutions, maxConcurrent);
      var shareElite = (reqSolutions === 1 && numWorkers > 1);
      var searchStartMs = Date.now();
      var totalTimeLimitSec = basePayload.timeLimitSeconds || null;
      var globalDeadlineMs = totalTimeLimitSec ? (searchStartMs + totalTimeLimitSec * 1000) : null;
      var batchCount = Math.max(1, Math.ceil(numWorkers / maxConcurrent));
      var perBatchBudgetSec = totalTimeLimitSec ? Math.max(1.5, totalTimeLimitSec / batchCount) : null;

      // Hard global wall-clock watchdog so time-limited searches NEVER overrun the timer
      if (totalTimeLimitSec) {
        globalWatchdogTimer = setTimeout(function () {
          if (!finalized) {
            stopScheduleSearch(false);
            globalForceTimer = setTimeout(function () {
              if (!finalized) stopScheduleSearch(true);
            }, 600);
          }
        }, Math.round(totalTimeLimitSec * 1000) + 250);
      }

      function saveBrowserAutosave(assignArr, objVal) {
        try {
          var cleanArr = meta.twoPeriodMode
            ? consolidatePeriods(assignArr, meta.activeNumDays, meta.adjList, meta.groupStudentCount, meta.maxCap)
            : assignArr;
          var builtS = assignToScheduleObj(cleanArr, meta.groups, meta.activeSlots);
          localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify({
            available: true,
            saved_at_utc: new Date().toISOString().slice(0, 19) + 'Z',
            objective_value: objVal,
            course_count: Object.keys(builtS.schedule).length,
            day_count: Object.keys(builtS.by_date).length,
            schedule: builtS.schedule,
            by_date: builtS.by_date
          }));
        } catch (_) {}
      }

      var blob = new Blob([global.SOLVER_WORKER_SOURCE], { type: 'application/javascript' });
      activeWorkerUrl = URL.createObjectURL(blob);

      var finishedResults = [];
      var workerStates = [];
      var nextToLaunch = 0;
      var completedCount = 0;
      var finalized = false;
      var globalSharedBestObj = Infinity;
      var globalSharedBestH3 = Infinity;
      var globalLastImpMs = searchStartMs;
      var globalAutoStoppedPlateau = false;
      var plateauSecLimit = Number(params.auto_stop_plateau_seconds) || 0;

      function aggregateProgress() {
        if (!onProgress || finalized) return;
        var bestIdx = -1;
        var totalMoves = 0;
        var maxElapsed = 0;
        var minSinceLast = Infinity;
        var totalImps = 0;
        for (var i = 0; i < workerStates.length; i++) {
          var p = workerStates[i].progress;
          if (!p) continue;
          totalMoves += p.moves_evaluated || 0;
          totalImps += p.improvements_count || 0;
          if ((p.elapsed_seconds || 0) > maxElapsed) maxElapsed = p.elapsed_seconds || 0;
          if (p.seconds_since_last_improvement !== undefined && p.seconds_since_last_improvement < minSinceLast) {
            minSinceLast = p.seconds_since_last_improvement;
          }
          if (p.live_objective !== null && p.live_objective !== undefined) {
            if (bestIdx === -1) bestIdx = i;
            else {
              var curP = workerStates[bestIdx].progress;
              var pH3 = p.live_hard_c3 !== null && p.live_hard_c3 !== undefined ? p.live_hard_c3 : 0;
              var cH3 = curP.live_hard_c3 !== null && curP.live_hard_c3 !== undefined ? curP.live_hard_c3 : 0;
              if (pH3 < cH3 || (pH3 === cH3 && p.live_objective < curP.live_objective)) bestIdx = i;
            }
          }
        }
        var bestP = bestIdx >= 0 ? workerStates[bestIdx].progress : { phase: 'initializing', live_objective: null, live_hard_c3: null, total_improvement_pct: 0, last_delta: null, convergence_status: 'starting' };
        var nowT = Date.now();
        var wallElapsed = (nowT - searchStartMs) / 1000;
        var dispElapsed = totalTimeLimitSec ? Math.min(totalTimeLimitSec, wallElapsed) : Math.max(maxElapsed, wallElapsed);
        var hasGlobalBest = (globalSharedBestObj < Infinity);
        var globalSinceLast = hasGlobalBest ? Math.max(0, Math.round(((nowT - globalLastImpMs) / 1000) * 10) / 10) : 0;
        var globalConv = !hasGlobalBest ? 'starting' : (globalSinceLast >= 20 ? 'stable' : (globalSinceLast >= 8 ? 'slowing' : 'improving'));
        if (plateauSecLimit > 0 && hasGlobalBest && !globalAutoStoppedPlateau && globalSinceLast >= plateauSecLimit) {
          globalAutoStoppedPlateau = true;
          stopScheduleSearch(false);
        }
        onProgress({
          phase: bestP.phase || 'optimizing',
          elapsed_seconds: Math.round(dispElapsed * 10) / 10,
          seconds_since_last_improvement: globalSinceLast,
          improvements_count: totalImps,
          total_improvement_pct: bestP.total_improvement_pct || 0,
          live_objective: bestP.live_objective,
          live_hard_c3: bestP.live_hard_c3,
          live_quality_index: (bestP.live_hard_c3 && bestP.live_hard_c3 > 0) ? null : bestP.live_quality_index,
          live_penalty_per_student: bestP.live_penalty_per_student,
          last_delta: bestP.last_delta,
          convergence_status: globalConv,
          moves_evaluated: totalMoves,
          active_workers: activeWorkers.length,
          requested_solutions: reqSolutions,
          has_live_snapshot: !!liveSnapshotState
        });
      }

      function finalizeAll() {
        if (finalized) return;
        finalized = true;
        cleanupWorkers();
        try {

        var evalOpts = {
          consecutive3Mode: meta.c3Mode,
          fairnessMultiConsec: meta.fairness,
          fairnessMode: meta.fairnessMode,
          studentWeights: meta.studentWeights,
          manualOverrides: meta.manualOverrides,
          titaniumLinks: meta.validLinks,
          courseDateConstraints: meta.courseDateConstraints,
          twoPeriodMode: meta.twoPeriodMode,
          allowEasyMediumSameDay: meta.allowEasyMediumSameDay,
          twoPeriodCap: meta.twoPeriodCap,
          twoPeriodPenaltyMode: meta.twoPeriodPenaltyMode
        };

        var validCandidates = [];
        var totalMovesAll = 0;
        var anyStoppedByUser = false;
        var anyAutoPlateau = !!globalAutoStoppedPlateau;
        var lastTermReason = 'TIME_LIMIT';

        finishedResults.forEach(function (res) {
          totalMovesAll += res.moves || 0;
          if (res.stoppedByUser && !globalAutoStoppedPlateau) anyStoppedByUser = true;
          if (res.autoStoppedPlateau) anyAutoPlateau = true;
          if (res.terminationReason) lastTermReason = res.terminationReason;
          if (!res.assign) return;
          var finalAssign = meta.twoPeriodMode
            ? consolidatePeriods(res.assign, meta.activeNumDays, meta.adjList, meta.groupStudentCount, meta.maxCap)
            : res.assign;
          res.assign = finalAssign;
          var builtS = assignToScheduleObj(finalAssign, meta.groups, meta.activeSlots);
          var evaluation = Core.evaluateSchedule(
            builtS.schedule, meta.registrations, meta.difficulties, meta.examRequired,
            meta.nonStudyHolidays, meta.targets, meta.cTargets, meta.maxCap, evalOpts
          );
          validCandidates.push({
            solver_status: res.status || 'FEASIBLE',
            termination_reason: res.terminationReason || 'TIME_LIMIT',
            seed_used: res.seedUsed,
            moves: res.moves || 0,
            objective_value: evaluation.objective_score,
            weighted_objective_value: (evaluation.weighted_objective_score !== undefined ? evaluation.weighted_objective_score : evaluation.objective_score),
            hard_c3_violations: evaluation.hard_c3_violations,
            instrumentation: res.instrumentation || null,
            schedule: builtS.schedule,
            by_date: builtS.by_date,
            evaluation: evaluation
          });
        });

        if (!validCandidates.length) {
          onComplete({
            status: 'UNKNOWN',
            span_status: meta.spanStatus,
            termination_reason: lastTermReason || 'SEED_CONSTRUCTION_FAILED',
            proven_optimal: false,
            mode: meta.mode,
            seed_used: meta.baseSeed,
            requested_solutions: reqSolutions,
            returned_solutions: 0,
            message: trSc('لم يتمكن المحرك من العثور على جدول ابتدائي صالح خلال المحاولات/المهلة المتاحة (الحالة: UNKNOWN — لم تثبت الاستحالة رياضيًا).', 'Engine could not find a feasible initial schedule within the attempts/time limit (Status: UNKNOWN — infeasibility not proven).'),
            eligible_date_count: meta.activeNumDays,
            eligible_dates: meta.activeDates,
          two_period_mode: meta.twoPeriodMode,
            difficulty_targets_applied: meta.targets,
            course_targets_applied: meta.cTargets,
            solutions: [],
            manual_override_audit: meta.ovAudit
          });
          return;
        }

        // Sort strictly: hard_c3_violations asc, objective_value asc, consecutive_student_count asc
        validCandidates.sort(function (a, b) {
          if (a.hard_c3_violations !== b.hard_c3_violations) return a.hard_c3_violations - b.hard_c3_violations;
          var wa = (a.weighted_objective_value !== undefined) ? a.weighted_objective_value : a.objective_value;
          var wb = (b.weighted_objective_value !== undefined) ? b.weighted_objective_value : b.objective_value;
          if (wa !== wb) return wa - wb;
          if (a.objective_value !== b.objective_value) return a.objective_value - b.objective_value;
          return a.evaluation.consecutive_student_count - b.evaluation.consecutive_student_count;
        });

        // Deduplicate identical & near-duplicate schedules (similarity > 0.95)
        var selected = [];
        var duplicatesSkipped = 0;
        for (var i = 0; i < validCandidates.length && selected.length < reqSolutions; i++) {
          var cand = validCandidates[i];
          var isDup = false;
          for (var j = 0; j < selected.length; j++) {
            var sim = Core.scheduleSimilarity(cand.schedule, selected[j].schedule);
            if (sim > 0.95) { isDup = true; break; }
          }
          if (!isDup) {
            cand.similarity_to_best_pct = selected.length === 0
              ? 100
              : Math.round(Core.scheduleSimilarity(cand.schedule, selected[0].schedule) * 1000) / 10;
            cand.solution_index = selected.length + 1;
            cand.best_bound = null;
            cand.optimality_gap_pct = null;
            cand.proven_optimal_for_stage = (cand.solver_status === 'OPTIMAL_OBJECTIVE');
            selected.push(cand);
          } else {
            duplicatesSkipped++;
          }
        }

        // Save best to browser autosave
        if (selected.length && finishedResults.length) {
          var bestRes = finishedResults.find(function (r) { return r.seedUsed === selected[0].seed_used && r.assign; });
          if (bestRes && bestRes.assign) saveBrowserAutosave(bestRes.assign, selected[0].objective_value);
        }

        var topSol = selected[0];
        var topStatus = topSol.solver_status;
        if (meta.c3Mode === 'hard' && topSol.hard_c3_violations > 0) {
          topStatus = 'FEASIBLE_WITH_HARD_VIOLATION';
        } else if (topSol.objective_value === 0 && topSol.hard_c3_violations === 0) {
          topStatus = 'OPTIMAL_OBJECTIVE';
        } else {
          topStatus = 'FEASIBLE';
        }

        var wsRes = finishedResults.find(function (r) { return r.warmStartAccepted || r.warmStartRejectReason; });
        var warmNote = '';
        if (meta.warmMatched > 0) {
          if (wsRes && wsRes.warmStartAccepted) {
            warmNote = trSc(' (تم التحسين فعليًا فوق الجدول المبدئي — البداية كانت: ضرر ' + wsRes.warmStartInitialObj + '، ومخالفات 3-متتالي: ' + wsRes.warmStartInitialH3 + ').', ' (Optimized from warm-start — initial penalty: ' + wsRes.warmStartInitialObj + ', 3-consec violations: ' + wsRes.warmStartInitialH3 + ').');
            if (meta.c3Mode === 'hard' && wsRes.warmStartInitialH3 > 0 && topSol.hard_c3_violations === 0) {
              meta.warmWarnings.push(trSc('الجدول المبدئي المرفوع كان يحتوي على ' + wsRes.warmStartInitialH3 + ' مخالفة لـ 3 أيام متتالية (ضرر ' + wsRes.warmStartInitialObj + ')؛ لذلك استبدله المحرك بأفضل جدول يحقق 0 مخالفات في وضع Hard (ضرر ' + topSol.objective_value + ').', 'The uploaded warm-start schedule had ' + wsRes.warmStartInitialH3 + ' violation(s) of 3 consecutive exam days (penalty ' + wsRes.warmStartInitialObj + '); the engine replaced it with the best schedule achieving 0 violations in Hard mode (penalty ' + topSol.objective_value + ').'));
            }
          } else if (wsRes && wsRes.warmStartRejectReason) {
            meta.warmWarnings.push(trSc('لم يقبل المحرك الجدول المبدئي وبدأ من الصفر بسبب: ' + wsRes.warmStartRejectReason + '.', 'The engine rejected the warm-start schedule and started from scratch due to: ' + wsRes.warmStartRejectReason + '.'));
          }
        }
        var altNote = reqSolutions > 1
          ? trSc(' تم العثور على ' + selected.length + ' من أصل ' + reqSolutions + ' بدائل مميزة' + (duplicatesSkipped ? ' (استُبعدت ' + duplicatesSkipped + ' نتائج متطابقة/شديدة التشابه)' : '') + '.', ' Found ' + selected.length + ' of ' + reqSolutions + ' distinct alternatives' + (duplicatesSkipped ? ' (' + duplicatesSkipped + ' near-duplicates skipped)' : '') + '.')
          : '';
        var baseMsg;
        if (topStatus === 'OPTIMAL_OBJECTIVE') {
          baseMsg = trSc('تم الوصول إلى صفر نقاط ضرر (OPTIMAL_OBJECTIVE) مع تحقيق جميع القيود الصارمة.', 'Reached zero penalty (OPTIMAL_OBJECTIVE) with all hard constraints satisfied.');
        } else if (topStatus === 'FEASIBLE_WITH_HARD_VIOLATION') {
          baseMsg = trSc('⚠️ تحذير: لم يُعثر على جدول يحقق المنع الصارم (0 طلاب بـ 3 أيام متتالية) خلال المهلة؛ يُعرض أفضل جدول محاولة (' + topSol.evaluation.students_with_3plus_consecutive_days + ' طالب بـ 3 أيام متتالية، نقاط الضرر: ' + topSol.objective_value + ') ولا يُصنّف كمستوفٍ لوضع Hard.', '⚠️ Warning: No schedule achieved strict 0 students with 3+ consecutive days within the limit; showing best-effort attempt (' + topSol.evaluation.students_with_3plus_consecutive_days + ' student(s) with 3+ consec days, penalty: ' + topSol.objective_value + ').');
        } else if (anyAutoPlateau) {
          baseMsg = trSc('تم الإيقاف التلقائي عند التشبّع وتسليم أفضل جدول صالح (نقاط الضرر: ' + topSol.objective_value + ' · بعد ' + totalMovesAll.toLocaleString() + ' محاولة).', 'Auto-stopped on plateau and delivered best feasible schedule (Penalty: ' + topSol.objective_value + ' · after ' + totalMovesAll.toLocaleString() + ' moves).');
        } else if (anyStoppedByUser) {
          baseMsg = trSc('تم إيقاف البحث يدويًا وتسليم أفضل جدول صالح (نقاط الضرر: ' + topSol.objective_value + ' · بعد ' + totalMovesAll.toLocaleString() + ' محاولة).', 'Search stopped manually; delivered best feasible schedule (Penalty: ' + topSol.objective_value + ' · after ' + totalMovesAll.toLocaleString() + ' moves).');
        } else {
          baseMsg = trSc('تم العثور على جدول محسّن وصالح (نقاط الضرر: ' + topSol.objective_value + ' · بعد ' + totalMovesAll.toLocaleString() + ' محاولة).', 'Found an optimized feasible schedule (Penalty: ' + topSol.objective_value + ' · after ' + totalMovesAll.toLocaleString() + ' moves).');
        }

        onComplete({
          status: topStatus,
          span_status: meta.spanStatus,
          termination_reason: topSol.termination_reason,
          proven_optimal: topStatus === 'OPTIMAL_OBJECTIVE',
          stopped_by_user: anyStoppedByUser,
          seed_used: topSol.seed_used,
          proven_clique_size: meta.cliqueSize,
          requested_solutions: reqSolutions,
          returned_solutions: selected.length,
          duplicates_skipped: duplicatesSkipped,
          warm_start_courses_matched: meta.warmMatched,
          max_students_per_day: meta.maxCap,
          mode: meta.mode,
          min_span_found: meta.minSpanFound,
          extra_span_days_applied: meta.extraSpanDays,
          consecutive_3_mode_applied: meta.c3Mode,
          fairness_multi_consec_applied: meta.fairness,
          fairness_mode_applied: meta.fairnessMode,
          difficulty_targets_applied: meta.targets,
          course_targets_applied: meta.cTargets,
          message: baseMsg + altNote + warmNote,
          eligible_date_count: meta.activeNumDays,
          eligible_dates: meta.activeDates,
          min_span_end_date: meta.activeDates[meta.activeDates.length - 1],
          warm_start_warnings: meta.warmWarnings,
          solutions: selected,
          manual_override_audit: meta.ovAudit
        });
        } catch (finErr) {
          if (onError) onError(finErr);
        }
      }

      function launchNextWorker() {
        if (globalDeadlineMs && Date.now() >= globalDeadlineMs - 250) {
          if (activeWorkers.length === 0 && !finalized) finalizeAll();
          return;
        }
        while (activeWorkers.length < maxConcurrent && nextToLaunch < numWorkers && !finalized && !userStopRequested) {
          if (globalDeadlineMs && Date.now() >= globalDeadlineMs - 250) break;
          (function (slotIdx) {
            var wSeed = (meta.baseSeed + slotIdx * 7919) >>> 0;
            var w = new Worker(activeWorkerUrl);
            var st = {
              slotIdx: slotIdx,
              worker: w,
              seed: wSeed,
              progress: null,
              lastBestAssign: null,
              lastBestObj: null,
              lastBestH3: null,
              lastMoves: 0,
              done: false
            };
            workerStates.push(st);
            activeWorkers.push(st);

            w.onmessage = function (ev) {
              var msg = ev.data || {};
              if (msg.type === 'progress') {
                st.progress = msg.progress;
                if (msg.progress) {
                  if (msg.progress.moves_evaluated) st.lastMoves = msg.progress.moves_evaluated;
                  if (msg.progress.best_assign) {
                    st.lastBestAssign = msg.progress.best_assign;
                    st.lastBestObj = msg.progress.live_objective;
                    st.lastBestH3 = msg.progress.live_hard_c3;
                    var bObj = msg.progress.live_objective;
                    var bH3 = (msg.progress.live_hard_c3 !== null && msg.progress.live_hard_c3 !== undefined) ? msg.progress.live_hard_c3 : 0;
                    var isGlobalImp = (bH3 < globalSharedBestH3) || (bH3 === globalSharedBestH3 && bObj < globalSharedBestObj);
                    if (isGlobalImp) {
                      globalSharedBestH3 = bH3;
                      globalSharedBestObj = bObj;
                      globalLastImpMs = Date.now();
                      liveSnapshotState = {
                        assign: msg.progress.best_assign.slice(),
                        objective: bObj,
                        hard_c3: bH3,
                        elapsed_seconds: Math.round(((Date.now() - searchStartMs) / 1000) * 10) / 10,
                        meta: meta
                      };
                      saveBrowserAutosave(msg.progress.best_assign, msg.progress.live_objective);
                      if (shareElite) {
                        for (var ai = 0; ai < activeWorkers.length; ai++) {
                          if (activeWorkers[ai] !== st && !activeWorkers[ai].done) {
                            try {
                              activeWorkers[ai].worker.postMessage({
                                type: 'inject_elite',
                                assign: msg.progress.best_assign,
                                obj: bObj,
                                h3: bH3
                              });
                            } catch (_) {}
                          }
                        }
                      }
                    }
                  }
                }
                aggregateProgress();
              } else if (msg.type === 'done') {
                if (st.done) return;
                st.done = true;
                try { w.terminate(); } catch (_) {}
                activeWorkers = activeWorkers.filter(function (x) { return x !== st; });
                finishedResults.push(msg);
                completedCount++;
                if (completedCount >= numWorkers || (userStopRequested && activeWorkers.length === 0)) {
                  finalizeAll();
                } else if (!userStopRequested) {
                  launchNextWorker();
                }
              } else if (msg.type === 'error') {
                if (st.done) return;
                st.done = true;
                try { w.terminate(); } catch (_) {}
                activeWorkers = activeWorkers.filter(function (x) { return x !== st; });
                completedCount++;
                var allDoneErr = (completedCount >= numWorkers) || (userStopRequested && activeWorkers.length === 0);
                if (allDoneErr && finishedResults.length === 0) {
                  finalized = true;
                  cleanupWorkers();
                  if (onError) onError(new Error(msg.error || trSc('حدث خطأ أثناء التحسين', 'An error occurred during optimization.')));
                } else if (allDoneErr) {
                  finalizeAll();
                } else if (!userStopRequested) {
                  launchNextWorker();
                }
              }
            };

            w.onerror = function (err) {
              if (st.done) return;
              st.done = true;
              try { w.terminate(); } catch (_) {}
              activeWorkers = activeWorkers.filter(function (x) { return x !== st; });
              completedCount++;
              var allDoneOnErr = (completedCount >= numWorkers) || (userStopRequested && activeWorkers.length === 0);
              if (allDoneOnErr && finishedResults.length === 0) {
                finalized = true;
                cleanupWorkers();
                if (onError) onError(new Error((err && err.message) || trSc('تعذر تشغيل محرك التحسين في المتصفح', 'Failed to start the browser optimization worker.')));
              } else if (allDoneOnErr) {
                finalizeAll();
              } else if (!userStopRequested) {
                launchNextWorker();
              }
            };

            // Only pass warmStartAssign to slot 0 so alternatives genuinely diversify!
            // Slot 0 always uses proven 'standard' construction; slot 1 (when numWorkers >= 2) explores 'student_aware'.
            var wTimeLimit = basePayload.timeLimitSeconds;
            if (globalDeadlineMs) {
              var remSec = (globalDeadlineMs - Date.now()) / 1000;
              if (remSec <= 0.25) {
                // Global deadline already reached; skip launching queued worker
                return;
              }
              wTimeLimit = Math.min(remSec, perBatchBudgetSec || remSec);
            }
            var wPayload = Object.assign({}, basePayload, {
              seed: wSeed,
              timeLimitSeconds: wTimeLimit,
              seedMode: (slotIdx === 1 && numWorkers >= 2) ? 'student_aware' : 'standard',
              warmStartAssign: slotIdx === 0 ? basePayload.warmStartAssign : null
            });
            w.postMessage({ type: 'start', payload: wPayload });
          })(nextToLaunch);
          nextToLaunch++;
        }
      }

      launchNextWorker();
    } catch (e) {
      cleanupWorkers();
      if (onError) onError(e);
    }
  }

  function stopScheduleSearch(forceImmediate) {
    userStopRequested = true;
    if (!activeWorkers.length) return;
    var snapshot = activeWorkers.slice();
    function forceDeliverAll() {
      for (var j = 0; j < snapshot.length; j++) {
        var st = snapshot[j];
        if (!st.done && st.worker && st.worker.onmessage) {
          st.worker.onmessage({
            data: {
              type: 'done',
              assign: st.lastBestAssign,
              objective: st.lastBestObj,
              hardC3Violations: st.lastBestH3,
              moves: st.lastMoves,
              stoppedByUser: true,
              seedUsed: st.seed,
              terminationReason: 'USER_STOP',
              status: st.lastBestAssign ? 'FEASIBLE' : 'UNKNOWN'
            }
          });
        }
      }
    }
    if (forceImmediate) {
      forceDeliverAll();
      return;
    }
    for (var i = 0; i < snapshot.length; i++) {
      try { snapshot[i].worker.postMessage({ type: 'stop' }); } catch (_) {}
    }
    setTimeout(forceDeliverAll, 350);
  }

  function getLiveSnapshot() {
    if (!liveSnapshotState || !liveSnapshotState.assign || !liveSnapshotState.meta) return null;
    var snapMeta = liveSnapshotState.meta;
    var cleanArr = snapMeta.twoPeriodMode
      ? consolidatePeriods(liveSnapshotState.assign, snapMeta.activeNumDays, snapMeta.adjList, snapMeta.groupStudentCount, snapMeta.maxCap)
      : liveSnapshotState.assign;
    var built = assignToScheduleObj(cleanArr, snapMeta.groups, snapMeta.activeSlots);
    return {
      schedule: built.schedule,
      by_date: built.by_date,
      objective_value: liveSnapshotState.objective,
      hard_c3: liveSnapshotState.hard_c3,
      elapsed_seconds: liveSnapshotState.elapsed_seconds,
      two_period_mode: !!snapMeta.twoPeriodMode
    };
  }

  function getBrowserAutosave() {
    try {
      var raw = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (!raw) return { available: false };
      var d = JSON.parse(raw);
      return (d && d.schedule) ? d : { available: false };
    } catch (_) { return { available: false }; }
  }

  function clearBrowserAutosave() {
    try { localStorage.removeItem(AUTOSAVE_STORAGE_KEY); } catch (_) {}
  }

  var SolverClientAPI = {
    prepareProblemPayload: prepareProblemPayload,
    assignToScheduleObj: assignToScheduleObj,
    consolidateScheduleObj: function (scheduleObj, conflictAdj, courseCounts, maxCap) {
      var updated = Object.assign({}, scheduleObj || {});
      var byDayP1 = {};
      var byDayP2 = {};
      Object.keys(updated).forEach(function (c) {
        var raw = String(updated[c] || '');
        if (!raw) return;
        var parts = raw.split('|');
        var d = parts[0];
        var p = parts[1] === '2' ? '2' : '1';
        if (p === '1') (byDayP1[d] = byDayP1[d] || []).push(c);
        else (byDayP2[d] = byDayP2[d] || []).push(c);
      });
      var moved = 0;
      Object.keys(byDayP2).forEach(function (d) {
        var p1 = byDayP1[d] || [];
        var p2 = byDayP2[d] || [];
        var p1Load = p1.reduce(function (acc, c) { return acc + ((courseCounts && courseCounts[c]) || 0); }, 0);
        p2.sort(function (a, b) { return ((courseCounts && courseCounts[b]) || 0) - ((courseCounts && courseCounts[a]) || 0); });
        p2.forEach(function (c) {
          var cLoad = (courseCounts && courseCounts[c]) || 0;
          if (maxCap && maxCap > 0 && (p1Load + cLoad) > maxCap) return;
          var confs = (conflictAdj && conflictAdj[c]) || {};
          var hasC = p1.some(function (x) { return !!confs[x]; });
          if (!hasC) {
            updated[c] = d + '|1';
            p1.push(c);
            p1Load += cLoad;
            moved++;
          }
        });
      });
      return { schedule: updated, moved: moved };
    },
    findProvenCliqueSize: findProvenCliqueSize,
    startScheduleSearch: startScheduleSearch,
    stopScheduleSearch: stopScheduleSearch,
    getLiveSnapshot: getLiveSnapshot,
    getBrowserAutosave: getBrowserAutosave,
    clearBrowserAutosave: clearBrowserAutosave
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SolverClientAPI;
  }
  if (global) {
    global.SolverClient = SolverClientAPI;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
