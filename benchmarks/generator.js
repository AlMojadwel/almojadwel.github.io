// Smart Scheduler 3.5.12 — Deterministic Benchmark Data Generator
// Generates all 8 standard benchmark scenarios using seeded mulberry32 PRNG.
'use strict';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateCase(opts) {
  const rng = mulberry32(opts.seed || 42);
  const numCourses = opts.numCourses;
  const numStudents = opts.numStudents;
  const avgCourses = opts.avgCourses || 5;
  const clusterCount = opts.clusters || Math.max(2, Math.floor(numCourses / 8));
  const crossProb = opts.crossProb !== undefined ? opts.crossProb : 0.25;

  const courses = [];
  const difficulties = {};
  const examRequired = {};
  const diffPool = ['easy', 'medium', 'hard'];
  for (let i = 0; i < numCourses; i++) {
    const c = 'C' + String(i + 1).padStart(3, '0');
    courses.push(c);
    difficulties[c] = diffPool[Math.floor(rng() * 3)];
    examRequired[c] = true;
  }

  const registrations = {};
  for (let s = 0; s < numStudents; s++) {
    const sid = 'S' + String(s + 1).padStart(5, '0');
    const primaryCluster = s % clusterCount;
    const targetLen = Math.max(2, Math.min(numCourses, Math.round(avgCourses + (rng() - 0.5) * 3)));
    const picked = new Set();
    let guard = 0;
    while (picked.size < targetLen && guard < numCourses * 5) {
      guard++;
      let idx;
      if (rng() < crossProb) {
        idx = Math.floor(rng() * numCourses);
      } else {
        const cSize = Math.ceil(numCourses / clusterCount);
        const start = primaryCluster * cSize;
        const end = Math.min(numCourses, start + cSize);
        idx = start + Math.floor(rng() * Math.max(1, end - start));
      }
      picked.add(courses[idx]);
    }
    registrations[sid] = Array.from(picked);
  }

  // Optional high-load students (e.g. 35 and 45 courses for dayScratch boundary testing)
  if (opts.highLoadCounts && opts.highLoadCounts.length) {
    opts.highLoadCounts.forEach(function (cnt, idx) {
      const sid = 'S_HIGH_' + (idx + 1);
      const take = Math.min(numCourses, cnt);
      registrations[sid] = courses.slice(0, take);
    });
  }

  // Optional Titanium Links (find non-conflicting pairs with mixed difficulties)
  const titaniumLinks = [];
  if (opts.titaniumCount && opts.titaniumCount > 0) {
    const used = new Set();
    const pairSet = new Set();
    Object.keys(registrations).forEach(function (s) {
      const enr = registrations[s];
      for (let i = 0; i < enr.length; i++) {
        for (let j = i + 1; j < enr.length; j++) {
          const a = enr[i] < enr[j] ? enr[i] : enr[j];
          const b = enr[i] < enr[j] ? enr[j] : enr[i];
          pairSet.add(a + '\u0000' + b);
        }
      }
    });
    for (let i = 0; i < courses.length && titaniumLinks.length < opts.titaniumCount; i++) {
      if (used.has(courses[i])) continue;
      for (let j = i + 1; j < courses.length; j++) {
        if (used.has(courses[j])) continue;
        const k = courses[i] + '\u0000' + courses[j];
        if (!pairSet.has(k)) {
          difficulties[courses[i]] = 'easy';
          difficulties[courses[j]] = 'hard';
          titaniumLinks.push([courses[i], courses[j]]);
          used.add(courses[i]);
          used.add(courses[j]);
          break;
        }
      }
    }
  }

  return {
    name: opts.name,
    params: {
      registrations: registrations,
      difficulties: difficulties,
      exam_required: examRequired,
      difficulty_targets: { easy: 1, medium: 2, hard: 3 },
      course_targets: {},
      manual_overrides: opts.manualOverrides || [],
      titanium_links: titaniumLinks,
      mode: opts.mode || 'fixed',
      start_date: '2026-12-26',
      end_date: opts.endDate || '2027-01-20',
      max_horizon_days: 60,
      blocked_weekdays: [4],
      holidays: opts.holidays || [],
      non_study_holidays: opts.nonStudyHolidays || [],
      consecutive_3_mode: opts.c3Mode || 'hard',
      fairness_multi_consec: opts.fairness !== false,
      max_students_per_day: opts.maxCap || null,
      extra_span_days: opts.extraSpanDays !== undefined ? opts.extraSpanDays : 3
    }
  };
}

function getBenchmarkSuite() {
  return [
    generateCase({ name: 'S1_small_sparse', seed: 1001, numCourses: 20, numStudents: 100, avgCourses: 4, clusters: 4, crossProb: 0.12, endDate: '2027-01-10' }),
    generateCase({ name: 'M1_medium_realistic', seed: 2001, numCourses: 53, numStudents: 250, avgCourses: 5.5, clusters: 6, crossProb: 0.28, endDate: '2027-01-20' }),
    generateCase({ name: 'M2_high_load_student', seed: 2002, numCourses: 53, numStudents: 200, avgCourses: 5, clusters: 6, crossProb: 0.20, highLoadCounts: [35, 45], mode: 'auto', extraSpanDays: 5 }),
    generateCase({ name: 'M3_titanium_mixed', seed: 2003, numCourses: 53, numStudents: 250, avgCourses: 5, clusters: 6, crossProb: 0.22, titaniumCount: 4, endDate: '2027-01-20' }),
    generateCase({ name: 'M4_tight_cap_holidays', seed: 2004, numCourses: 45, numStudents: 240, avgCourses: 5, clusters: 5, crossProb: 0.22, maxCap: 150, holidays: ['2027-01-01'], nonStudyHolidays: ['2027-01-07'], endDate: '2027-01-25' }),
    generateCase({ name: 'M5_hard_c3_tight', seed: 2005, numCourses: 50, numStudents: 260, avgCourses: 6, clusters: 5, crossProb: 0.30, c3Mode: 'hard', endDate: '2027-01-16' }),
    generateCase({ name: 'L1_large_dense', seed: 3001, numCourses: 100, numStudents: 1200, avgCourses: 5.5, clusters: 8, crossProb: 0.30, endDate: '2027-01-28' }),
    generateCase({ name: 'XL1_xlarge', seed: 4001, numCourses: 200, numStudents: 3000, avgCourses: 5, clusters: 12, crossProb: 0.22, endDate: '2027-02-05' })
  ];
}

module.exports = { generateCase: generateCase, getBenchmarkSuite: getBenchmarkSuite };
