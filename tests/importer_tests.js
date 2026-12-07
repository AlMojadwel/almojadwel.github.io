// Smart Scheduler 3.6.7 — Automated Importer Tests (Node.js)
// Run with: node tests/importer_tests.js

const assert = require('assert');
global.window = global;
require('../js/core.js');
require('../js/importers.js');

const Importers = global.Importers;
assert(Importers && typeof Importers.parseRegistrations === 'function', 'Importers module failed to load');

function makeMockFile(name, text) {
  return {
    name: name,
    text: async () => text,
    arrayBuffer: async () => Buffer.from(text, 'utf8')
  };
}

async function run() {
  let passed = 0;

  // Test 1: Standard CSV with Arabic headers, student names & levels
  {
    const csv = [
      'كود الطالب,اسم الطالب,المادة,المستوى',
      '20260001,أحمد علي,رياضيات 1,الأول',
      '20260001,أحمد علي,فيزياء 1,الأول',
      '20260002,سارة محمد,فيزياء 1,الثاني',
      '20260002,سارة محمد,برمجة 1,الثاني'
    ].join('\n');
    const file = makeMockFile('regs.csv', csv);
    const info = await Importers.inspectUpload(file);
    assert(info && info.headers && info.headers.length >= 4, 'CSV inspectUpload failed');
    const res = await Importers.parseRegistrations(file, info.suggested_mapping, info.header_row, info.selected_sheet);
    assert.strictEqual(Object.keys(res.registrations).length, 2, 'Expected 2 students');
    assert.deepStrictEqual(res.registrations['20260001'].sort(), ['رياضيات 1', 'فيزياء 1'].sort());
    assert.deepStrictEqual(res.registrations['20260002'].sort(), ['برمجة 1', 'فيزياء 1'].sort());
    assert.strictEqual(res.student_names['20260001'], 'أحمد علي');
    assert.strictEqual(res.student_levels['20260002'], 'الثاني');
    passed++;
    console.log('✓ Test 1 passed: Standard Arabic CSV registrations, names & levels');
  }

  // Test 2: Quoted CSV fields with commas and empty trailing rows
  {
    const csv = [
      'student_id,course_name',
      '1001,"Calculus I, Part A"',
      '1001,"Physics I"',
      ',',
      '1002,"Physics I"'
    ].join('\n');
    const file = makeMockFile('quoted.csv', csv);
    const info = await Importers.inspectUpload(file);
    const res = await Importers.parseRegistrations(file, info.suggested_mapping, info.header_row, info.selected_sheet);
    assert.strictEqual(Object.keys(res.registrations).length, 2);
    assert(res.registrations['1001'].includes('Calculus I, Part A'), 'Quoted comma course should be preserved');
    passed++;
    console.log('✓ Test 2 passed: Quoted CSV fields with commas & blank row tolerance');
  }

  // Test 3: Schedule CSV import (single-period & two-period formats)
  {
    const schedCsv = [
      'course,date,period',
      'MTH101,2027-01-10,1',
      'PHY101,2027-01-10,2',
      'CSE101,2027-01-13,1'
    ].join('\n');
    const file = makeMockFile('schedule.csv', schedCsv);
    const sched = await Importers.parseScheduleFile(file);
    assert(sched && typeof sched === 'object', 'parseScheduleFile returned empty');
    assert.strictEqual(sched['MTH101'], '2027-01-10|1');
    assert.strictEqual(sched['PHY101'], '2027-01-10|2');
    assert.strictEqual(sched['CSE101'], '2027-01-13|1');
    passed++;
    console.log('✓ Test 3 passed: Two-period schedule CSV import');
  }

  // Test 4: All courses (including dateless courses) remain exam-required by default (no hardcoded keyword exclusions)
  {
    const csv = [
      'كود الطالب,اسم المادة,تاريخ الامتحان',
      '3001,هندسة الموائع,',
      '3001,رياضيات 2,2027-01-12',
      '3001,مشروع التخرج,',
      '3002,هندسة الموائع,',
      '3002,رياضيات 2,2027-01-12'
    ].join('\n');
    const file = makeMockFile('dated_with_blanks.csv', csv);
    const info = await Importers.inspectUpload(file);
    const res = await Importers.parseRegistrations(file, info.suggested_mapping, info.header_row, info.selected_sheet);
    assert.strictEqual(res.default_exam_required['هندسة الموائع'], true, 'Dateless regular course must stay exam-required by default');
    assert.strictEqual(res.default_exam_required['رياضيات 2'], true, 'Dated course must be exam-required');
    assert.strictEqual(res.default_exam_required['مشروع التخرج'], true, 'All courses default to written exam without hardcoded exclusions');
    assert(res.courses_without_dates.includes('هندسة الموائع'), 'Dateless course should be flagged for admin review');
    passed++;
    console.log('✓ Test 4 passed: Dateless courses stay exam-required by default & flagged for review');
  }

  // Test 5: Standalone levels CSV import (parseLevelsFile)
  {
    const lvlCsv = ['كود الطالب,المستوى', '20260001,الأول', '20260002,الرابع'].join('\n');
    const lRes = await Importers.parseLevelsFile(makeMockFile('levels.csv', lvlCsv));
    assert.strictEqual(lRes.count, 2, 'Expected 2 student levels');
    assert.strictEqual(lRes.levels['20260001'], 'الأول');
    assert.strictEqual(lRes.levels['20260002'], 'الرابع');
    passed++;
    console.log('✓ Test 5 passed: Standalone levels CSV import (parseLevelsFile)');
  }

  console.log('\nALL ' + passed + ' / ' + passed + ' IMPORTER TESTS PASSED!');
}

run().catch(err => {
  console.error('Importer test failed:', err);
  process.exit(1);
});
