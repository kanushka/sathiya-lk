// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { chooseSnapshots, type SheetCell } from './exportSheet';
import { entry, school } from './fixtures';
import { buildSnapshots } from './publish';
import type { Grade, PeriodTemplate, PlanItem, SchoolClass, SchoolContext, Subject, Teacher, TemplateRow, Year } from './types';
import { joinedClassText, zonalSheets, type ZonalText } from './zonalSheet';

const year: Year = { id: 'y-2026', label: '2026', status: 'draft' };

const p = (start: string, end: string): TemplateRow => ({ type: 'period', start, end });
const assembly: TemplateRow = { type: 'activity', start: '07:30', end: '07:45', nameEn: 'Assembly', nameSi: 'රැස්වීම' };
const interval: TemplateRow = { type: 'interval', start: '09:05', end: '09:20' };
const week: TemplateRow[] = [assembly, p('07:45', '08:25'), p('08:25', '09:05'), interval, p('09:20', '10:00')];
const friday: TemplateRow[] = [p('07:45', '08:25'), p('08:25', '09:05')];
const mainTemplate: PeriodTemplate = { id: 'tpl-main', name: 'Main', isDefault: true, mode: 'perDay', rows: week, days: { 0: week, 1: week, 2: week, 3: week, 4: friday } };
const noAssembly: PeriodTemplate = { id: 'tpl-plain', name: 'Plain', isDefault: false, mode: 'same', rows: week.slice(1) };

const S = { science: 's-sci', maths: 's-maths', art: 's-art', dance: 's-dance' } as const;
const subjects: Subject[] = [
  { id: S.science, nameEn: 'Science', nameSi: 'විද්‍යාව', short: 'SCI', color: '#ffffff' },
  { id: S.maths, nameEn: 'Mathematics', nameSi: 'ගණිතය', short: 'MAT', color: '#ffffff' },
  { id: S.art, nameEn: 'Art', nameSi: 'චිත්‍ර', short: 'ART', color: '#ffffff' },
  { id: S.dance, nameEn: 'Dance', nameSi: 'නර්තනය', short: 'DAN', color: '#ffffff' },
];

const teacher = (id: string, staffId: string, name: string, extra: Partial<Teacher> = {}): Teacher => ({ id, staffId, name, isPrimary: false, subjectIds: [], grades: [6, 7], maxPerDay: 8, ...extra });
const agp = teacher('t-agp', 'SAT001', 'A. G. Perera', { code: 'AGP', subjectIds: [S.science, S.art] });
const ns = teacher('t-ns', 'SAT002', 'Nimal Silva', { subjectIds: [S.maths, S.dance] });
const si = teacher('t-si', 'SAT003', '', { nameSi: 'නිමල්' });

const aesthetic: PlanItem = { kind: 'group', key: 'aesthetic', nameEn: 'Aesthetic', optionSubjectIds: [S.art, S.dance], perWeek: 2 };
const grades: Grade[] = [
  { id: 'g-6', number: 6, plan: [{ kind: 'subject', subjectId: S.maths, perWeek: 5 }] },
  { id: 'g-7', number: 7, plan: [{ kind: 'subject', subjectId: S.science, perWeek: 5 }, aesthetic] },
];
const classes: SchoolClass[] = [
  { id: 'c-7b', gradeId: 'g-7', name: '7B', templateId: mainTemplate.id },
  { id: 'c-6a', gradeId: 'g-6', name: '6A', templateId: mainTemplate.id, classTeacherId: agp.id },
  { id: 'c-7a', gradeId: 'g-7', name: '7A', templateId: mainTemplate.id, classTeacherId: agp.id },
];

const ctx: SchoolContext = { school: { ...school, staffPrefix: 'SAT' }, teachers: [si, ns, agp], subjects, templates: [mainTemplate, noAssembly], grades, classes };
const entries = [
  entry('e-sci', 0, 1, ['c-7a', 'c-7b'], [[S.science, agp.id]]),
  entry('e-aes', 0, 2, ['c-7a'], [[S.art, agp.id], [S.dance, ns.id]], 'aesthetic'),
  entry('e-maths', 0, 3, ['c-6a'], [[S.maths, null]]),
  entry('e-6a-tue', 1, 1, ['c-6a'], [[S.maths, si.id]]),
];

const text: ZonalText = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  day: 'Day',
  period: 'Period',
  time: 'Time',
  free: '-',
  interval: 'Interval',
  teacherListSheet: 'Teachers',
  teacherSheet: 'Teacher timetables',
  gradeSheet: (g) => `Grade ${g}`,
  teacherListTitle: (y) => `Teachers ${y}`,
  teacherTitle: (y) => `Teacher timetable ${y}`,
  gradeTitle: (g, y) => `Grade ${g} timetable ${y}`,
  staffNo: 'Staff no.',
  name: 'Name',
  code: 'Code',
  teacher: 'Teacher',
  subject: 'Subject',
  classTeacher: 'Class teacher',
};

const build = (c: SchoolContext = ctx) => zonalSheets({ ctx: c, entries, snaps: buildSnapshots(c, entries, year) }, { lang: 'en', text });
const texts = (row: (SheetCell | null)[] | undefined) => (row ?? []).map((c) => c?.text ?? null);
const sheet = (name: string, c?: SchoolContext) => build(c).find((s) => s.name === name)!;

describe('zonalSheets', () => {
  it('sheet order is teacher list, teacher timetables, then grades ascending', () => {
    expect(build().map((s) => s.name)).toEqual(['Teachers', 'Teacher timetables', 'Grade 6', 'Grade 7']);
  });

  it('teacher list rows', () => {
    const list = sheet('Teachers');
    expect(list.print).toEqual({ titleRows: 4, titleCols: 0, orientation: 'portrait', pageStarts: [] });
    expect(list.columns).toEqual([10, 36, 12]);
    expect(list.rows[0]).toEqual([{ text: 'Siripura Central College', kind: 'school', span: 3 }, null, null]);
    expect(list.rows[1]![0]!.text).toBe('Teachers 2026');
    expect(list.rows[2]).toEqual([]);
    expect(texts(list.rows[3])).toEqual(['Staff no.', 'Name', 'Code']);
    expect(list.rows.slice(4).map(texts)).toEqual([
      ['1', 'A. G. Perera', 'AGP'],
      ['2', 'Nimal Silva', 'NS'],
      ['3', 'නිමල්', '3'],
    ]);
  });

  it('teacher list sorts staff numbers numerically', () => {
    const many = { ...ctx, teachers: [teacher('t-10', 'SAT010', 'Ten Person'), teacher('t-9', 'SAT009', 'Nine Person')] };
    expect(sheet('Teachers', many).rows.slice(4).map((r) => r[0]!.text)).toEqual(['9', '10']);
  });

  it('teacher header rows', () => {
    const rows = sheet('Teacher timetables').rows;
    expect(rows[0]).toEqual([{ text: 'Siripura Central College · Teacher timetable 2026', kind: 'title', span: 5 }, null, null, null, null]);
    expect(texts(rows[1])).toEqual(['Teacher', null, '1 AGP', '3 3', '2 NS']);
    expect(rows[1]![0]!.span).toBe(2);
    expect(texts(rows[2])).toEqual(['Subject', null, 'SCI/ART', '-', 'MAT/DAN']);
    expect(texts(rows[3])).toEqual(['Class teacher', null, '6A/7A', '-', '-']);
  });

  it('groups teacher columns by the subject they teach most, in subject order, primary teachers first', () => {
    const extra = [
      teacher('t-prim', 'SAT009', 'P. Primary', { isPrimary: true }),
      teacher('t-sci2', 'SAT004', 'S. Scientist', { subjectIds: [S.science] }),
      teacher('t-none', 'SAT005', 'N. None'),
    ];
    const c = { ...ctx, teachers: [...ctx.teachers, ...extra] };
    expect(texts(sheet('Teacher timetables', c).rows[1]).slice(2)).toEqual(['9 PP', '1 AGP', '4 SS', '3 3', '2 NS', '5 NN']);
    expect(texts(sheet('Teachers', c).rows[4]).slice(0, 1)).toEqual(['1']);
  });

  it('prints three days per page in portrait', () => {
    const sheets = zonalSheets({ ctx, entries, snaps: buildSnapshots(ctx, entries, year) }, { lang: 'en', text, orientation: 'portrait' });
    expect(sheets.slice(1).map((s) => [s.print!.orientation, s.print!.daysPerPage])).toEqual(sheets.slice(1).map(() => ['portrait', 3]));
    expect(sheets[1]!.print!.columnGroups).toBeDefined();
  });

  it('teacher sheet print setup', () => {
    expect(sheet('Teacher timetables').print).toEqual({ titleRows: 4, titleCols: 2, orientation: 'landscape', daysPerPage: 1, columnGroups: [3] });
    const primary = { ...ctx, teachers: [...ctx.teachers, teacher('t-prim', 'SAT009', 'P. Primary', { isPrimary: true })] };
    expect(sheet('Teacher timetables', primary).print!.columnGroups).toEqual([1, 3]);
  });

  it("day cell spans the day's rows", () => {
    const rows = sheet('Teacher timetables').rows;
    expect(rows[4]![0]).toMatchObject({ text: 'Monday', rowSpan: 5 });
    expect(rows.slice(5, 9).map((r) => r[0])).toEqual([null, null, null, null]);
    expect(rows[9]![0]).toMatchObject({ text: 'Tuesday', rowSpan: 5 });
    expect(rows[24]![0]).toMatchObject({ text: 'Friday', rowSpan: 2 });
    expect(rows).toHaveLength(4 + 5 * 4 + 2);
  });

  it('interval row spans all teacher columns', () => {
    const rows = sheet('Teacher timetables').rows;
    expect(rows[4]!.slice(1)).toEqual([{ text: 'Assembly', kind: 'band', span: 4 }, null, null, null]);
    expect(rows[7]!.slice(1)).toEqual([{ text: 'Interval', kind: 'band', span: 1 + 3 }, null, null, null]);
  });

  it('joined lesson text', () => {
    const rows = sheet('Teacher timetables').rows;
    expect(texts(rows[5])).toEqual([null, '1', '7A/B Science', '-', '-']);
    expect(rows[5]![2]!.kind).toBe('lesson');
    expect(rows[5]![3]!.kind).toBe('free');
    expect(texts(rows[6])).toEqual([null, '2', '7A Art', '-', '7A Dance']);
    expect(texts(rows[10])).toEqual([null, '1', '-', '6A Mathematics', '-']);
  });

  it('grade cell text', () => {
    const g7 = sheet('Grade 7');
    expect(g7.print).toEqual({ titleRows: 2, titleCols: 3, orientation: 'landscape', daysPerPage: 2 });
    expect(g7.rows[0]).toEqual([{ text: 'Siripura Central College · Grade 7 timetable 2026', kind: 'title', span: 5 }, null, null, null, null]);
    expect(texts(g7.rows[1])).toEqual(['Day', 'Period', 'Time', '7A\nAGP', '7B']);
    expect(g7.rows[2]!.slice(1)).toEqual([{ text: '', kind: 'band' }, { text: '07:30–07:45', kind: 'band' }, { text: 'Assembly', kind: 'band', span: 2 }, null]);
    expect(texts(g7.rows[3])).toEqual([null, '1', '07:45–08:25', 'Science\nAGP', 'Science\nAGP']);
    expect(texts(g7.rows[4])).toEqual([null, '2', '08:25–09:05', 'Art/Dance\n(AGP) (NS)', '-']);
    const g6 = sheet('Grade 6').rows;
    expect(g6[6]![3]).toEqual({ text: 'Mathematics', kind: 'lesson' });
    expect(g6[8]![3]).toEqual({ text: 'Mathematics\n3', kind: 'lesson' });
  });

  it('primary cells leave out the class teacher, who is in the header', () => {
    const c: SchoolContext = {
      ...ctx,
      grades: [{ id: 'g-5', number: 5, plan: [] }],
      classes: [
        { id: 'c-5a', gradeId: 'g-5', name: '5A', templateId: mainTemplate.id, classTeacherId: agp.id },
        { id: 'c-5b', gradeId: 'g-5', name: '5B', templateId: mainTemplate.id },
      ],
    };
    const own = [
      entry('e-own', 0, 1, ['c-5a'], [[S.science, agp.id]]),
      entry('e-other', 0, 2, ['c-5a'], [[S.maths, ns.id]]),
      entry('e-own-group', 1, 1, ['c-5a'], [[S.art, agp.id], [S.dance, agp.id]], 'aesthetic'),
      entry('e-mixed-group', 1, 2, ['c-5a'], [[S.art, agp.id], [S.dance, ns.id]], 'aesthetic'),
      entry('e-no-class-teacher', 0, 1, ['c-5b'], [[S.maths, ns.id]]),
    ];
    const rows = zonalSheets({ ctx: c, entries: own, snaps: buildSnapshots(c, own, year) }, { lang: 'en', text }).find((s) => s.name === 'Grade 5')!.rows;
    expect(texts(rows[1])).toEqual(['Day', 'Period', 'Time', '5A\nAGP', '5B']);
    expect(texts(rows[3])).toEqual([null, '1', '07:45–08:25', 'Science', 'Mathematics\nNS']);
    expect(texts(rows[4])).toEqual([null, '2', '08:25–09:05', 'Mathematics\nNS', '-']);
    expect(texts(rows[8])).toEqual([null, '1', '07:45–08:25', 'Art/Dance', '-']);
    expect(texts(rows[9])).toEqual([null, '2', '08:25–09:05', 'Art/Dance\n(AGP) (NS)', '-']);
  });

  it('uneven templates in a grade', () => {
    const uneven = { ...ctx, classes: ctx.classes.map((c) => (c.id === 'c-7b' ? { ...c, templateId: noAssembly.id } : c)) };
    const rows = sheet('Grade 7', uneven).rows;
    expect(rows[2]![1]).toEqual({ text: '1', kind: 'period' });
    expect(rows[2]![2]).toEqual({ text: '07:45–08:25', kind: 'period' });
    expect(rows[2]![3]).toEqual({ text: 'Assembly\n07:30–07:45', kind: 'activity' });
    expect(rows[2]![4]).toEqual({ text: 'Science\nAGP', kind: 'lesson' });
    expect(rows[2]![0]).toMatchObject({ text: 'Monday', rowSpan: 5 });
    expect(rows[6]![4]).toEqual({ text: '', kind: 'none' });
  });

  it('shows the time most classes use, and the odd class keeps its own time in its cell', () => {
    const late: PeriodTemplate = { id: 'tpl-late', name: 'Late', isDefault: false, mode: 'same', rows: [assembly, p('07:50', '08:25'), ...week.slice(2)] };
    const c: SchoolContext = {
      ...ctx,
      templates: [...ctx.templates, late],
      classes: [{ ...classes[2]!, templateId: late.id }, classes[0]!, { ...classes[0]!, id: 'c-7c', name: '7C' }],
    };
    const rows = sheet('Grade 7', c).rows;
    expect(texts(rows[3])).toEqual([null, '1', '07:45–08:25', 'Science\nAGP\n07:50–08:25', 'Science\nAGP', '-']);
    expect(texts(rows[4])).toEqual([null, '2', '08:25–09:05', 'Art/Dance\n(AGP) (NS)', '-', '-']);
  });

  it("uses each day's own times", () => {
    const shortFriday = { ...mainTemplate, days: { ...mainTemplate.days!, 4: [p('07:40', '08:10')] } } as PeriodTemplate;
    const rows = sheet('Grade 7', { ...ctx, templates: [shortFriday, noAssembly] }).rows;
    expect(texts(rows.at(-1)).slice(0, 3)).toEqual(['Friday', '1', '07:40–08:10']);
  });

  it('does not merge a band over a single class', () => {
    const rows = sheet('Grade 6').rows;
    expect(rows[2]!.slice(1)).toEqual([{ text: '', kind: 'band' }, { text: '07:30–07:45', kind: 'band' }, { text: 'Assembly', kind: 'band' }]);
  });

  it('skips a grade with no classes and the teacher sheet with no teachers', () => {
    const noTeachers = { ...ctx, teachers: [], classes: ctx.classes.filter((c) => c.id !== 'c-6a') };
    expect(build(noTeachers).map((s) => s.name)).toEqual(['Teachers', 'Grade 7']);
  });

  it('empty school', () => {
    const empty = { ...ctx, teachers: [], classes: [] };
    const sheets = build(empty);
    expect(sheets.map((s) => s.name)).toEqual(['Teachers']);
    expect(sheets[0]!.rows).toHaveLength(4);
    expect(texts(sheets[0]!.rows[3])).toEqual(['Staff no.', 'Name', 'Code']);
  });

  it('writes Sinhala names when the language is Sinhala', () => {
    const sheets = zonalSheets({ ctx, entries, snaps: buildSnapshots(ctx, entries, year) }, { lang: 'si', text });
    expect(sheets[1]!.rows[5]![2]!.text).toBe('7A/B විද්‍යාව');
    expect(sheets[3]!.rows[3]![3]!.text).toBe('විද්‍යාව\nAGP');
    expect(sheets[3]!.rows[2]![3]!.text).toBe('රැස්වීම');
  });
});

describe('zonalSheets edge cases', () => {
  it("reads a teacher cell's class names from class ids, so a '+' in a name survives", () => {
    const plus = { ...ctx, classes: ctx.classes.map((c) => (c.id === 'c-7b' ? { ...c, name: '7B+' } : c)) };
    expect(sheet('Teacher timetables', plus).rows[5]![2]!.text).toBe('7A/B+ Science');
  });

  it('a row is a band only when every class has the same row type and time there', () => {
    const lateAssembly: PeriodTemplate = { ...noAssembly, id: 'tpl-late', rows: [{ ...assembly, start: '07:35' }, ...week.slice(1)] };
    const uneven = { ...ctx, templates: [...ctx.templates, lateAssembly], classes: ctx.classes.map((c) => (c.id === 'c-7b' ? { ...c, templateId: lateAssembly.id } : c)) };
    const rows = sheet('Grade 7', uneven).rows;
    expect(rows[2]!.slice(1)).toEqual([
      { text: '', kind: 'period' },
      { text: '07:30–07:45', kind: 'period' },
      { text: 'Assembly', kind: 'activity' },
      { text: 'Assembly\n07:35–07:45', kind: 'activity' },
    ]);
    expect(rows[5]![3]).toEqual({ text: 'Interval', kind: 'band', span: 2 });
  });
});

describe('chooseSnapshots zonal', () => {
  it('returns every class and teacher', () => {
    const snaps = buildSnapshots(ctx, entries, year);
    const r = chooseSnapshots(snaps, { kind: 'zonal' });
    expect(r.classes.map((c) => c.className)).toEqual(['6A', '7A', '7B']);
    expect(r.teachers).toHaveLength(3);
  });
});

describe('joinedClassText', () => {
  it('writes a shared grade number once', () => {
    expect(joinedClassText(['7A', '7C', '7E'])).toBe('7A/C/E');
    expect(joinedClassText(['12 Arts', '12 Commerce'])).toBe('12 Arts/Commerce');
  });

  it('joins full names when grades differ', () => {
    expect(joinedClassText(['11B', '12A'])).toBe('11B/12A');
    expect(joinedClassText(['1A', '12A'])).toBe('1A/12A');
    expect(joinedClassText(['12 Arts', '11 B'])).toBe('12 Arts/11 B');
  });

  it('keeps a single name and names without a grade', () => {
    expect(joinedClassText(['7A'])).toBe('7A');
    expect(joinedClassText(['Red', 'Blue'])).toBe('Red/Blue');
  });
});
