// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { chooseSnapshots, timetableSheets, uniqueSheetNames, type SheetCell, type SheetOptions, type SheetText } from './exportSheet';
import { C, ctx, entries, T } from './fixtures';
import { buildSnapshots } from './publish';
import type { Year } from './types';

const year: Year = { id: 'y-2026', label: '2026', status: 'draft' };
const snaps = buildSnapshots(ctx, entries, year);

const text: SheetText = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  period: 'Period',
  classTitle: (g, n) => `Grade ${g} · ${n}`,
  teacherTitle: (n, id) => `${n} · ${id}`,
  subtitle: (y) => `Timetable ${y}`,
  classTeacher: (n) => `Class teacher ${n}`,
  interval: (s, e) => `Interval · ${s} – ${e}`,
  joined: (c) => `⧉ ${c}`,
  cellTime: (s, t) => `${s} · ${t}`,
  subject: 'Subject',
  teacher: 'Teacher',
};
const en: SheetOptions = { lang: 'en', text, subjects: ctx.subjects, teachers: ctx.teachers, entries };

const texts = (row: (SheetCell | null)[] | undefined) => (row ?? []).map((c) => c?.text ?? null);

describe('chooseSnapshots', () => {
  it('picks all classes in grade then name order', () => {
    const r = chooseSnapshots(snaps, { kind: 'classes' });
    expect(r.teachers).toEqual([]);
    expect(r.classes.map((c) => c.className)).toEqual(['1A', '6A', '6B', '6C', '12A']);
  });

  it('picks all teachers by name', () => {
    const r = chooseSnapshots(snaps, { kind: 'teachers' });
    expect(r.classes).toEqual([]);
    expect(r.teachers).toHaveLength(ctx.teachers.length);
    const names = r.teachers.map((t) => t.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('picks classes of the chosen grades', () => {
    expect(chooseSnapshots(snaps, { kind: 'grades', grades: [6, 12] }).classes.map((c) => c.className)).toEqual(['6A', '6B', '6C', '12A']);
    expect(chooseSnapshots(snaps, { kind: 'grades', grades: [] }).classes).toEqual([]);
  });

  it('picks the chosen teachers', () => {
    const r = chooseSnapshots(snaps, { kind: 'someTeachers', teacherIds: [T.perera, T.rizan] });
    expect(r.classes).toEqual([]);
    expect(r.teachers.map((t) => t.teacherId).sort()).toEqual([T.perera, T.rizan].sort());
  });
});

describe('timetableSheets', () => {
  const pick = (classIds: string[]) => ({ classes: snaps.classes.filter((c) => classIds.includes(c.classId)), teachers: [] });

  it('lays a class out like the print sheet: header, days across, periods and interval down', () => {
    const [sheet] = timetableSheets(pick([C.c6b]), en);
    expect(sheet!.name).toBe('6B');
    const rows = sheet!.rows;
    expect(rows[0]![0]).toEqual({ text: 'Siripura Central College', kind: 'school', span: 6 });
    expect(rows[1]![0]!.text).toBe('Grade 6 · 6B');
    expect(rows[2]![0]!.text).toBe('Timetable 2026 · Class teacher Mrs. N. Perera');
    expect(rows[3]).toEqual([]);
    expect(texts(rows[4])).toEqual(['Period', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    expect(rows).toHaveLength(5 + 9 + 4 + 15 + 2);
    expect(rows[5]![0]!.text).toBe('1\n07:45–08:30');
    expect(rows[9]![0]).toEqual({ text: 'Interval · 10:30 – 10:50', kind: 'band', span: 6 });
    expect(rows[9]!.slice(1)).toEqual([null, null, null, null, null]);
    expect(rows[10]![0]!.text).toBe('5\n10:50–11:30');
  });

  it('shows only the full subject name in class cells', () => {
    const rows = timetableSheets(pick([C.c6b]), en)[0]!.rows;
    expect(rows[5]![1]).toEqual({ text: 'Mathematics', kind: 'lesson', fill: '#D4ECEA' });
  });

  it('shows a group by its name only', () => {
    const rows = timetableSheets(pick([C.c6b]), en)[0]!.rows;
    expect(rows[6]![3]!.text).toBe('Religion');
  });

  it('lists each subject and its teacher under a class timetable, one row per group option', () => {
    const rows = timetableSheets(pick([C.c6b]), en)[0]!.rows;
    const list = rows.slice(5 + 9);
    expect(list.slice(0, 3)).toEqual([[], [], []]);
    expect(list[3]).toEqual([{ text: 'Subject', kind: 'head', span: 3 }, null, null, { text: 'Teacher', kind: 'head', span: 3 }, null, null]);
    expect(list[4]).toEqual([{ text: 'Mathematics', kind: 'lesson', span: 3 }, null, null, { text: 'Mrs. N. Perera', kind: 'lesson', span: 3 }, null, null]);
    const pairs = list.slice(4).filter((r) => r[0]!.kind === 'lesson').map((r) => [r[0]!.text, r[3]!.text]);
    expect(pairs.map(([s]) => s)).toContain('Buddhism');
    expect(pairs.map(([s]) => s)).toContain('Islam');
    expect(pairs.map(([s]) => s)).not.toContain('Religion');
    expect(new Set(pairs.map((p) => p.join('|'))).size).toBe(pairs.length);
  });

  it('lists the subjects of each group under the group name shown in the timetable', () => {
    const rows = timetableSheets(pick([C.c6b]), en)[0]!.rows;
    const at = rows.findIndex((r) => r[0]?.kind === 'band' && r[0].text === 'Religion');
    expect(rows[at]).toEqual([{ text: 'Religion', kind: 'band', span: 6 }, null, null, null, null, null]);
    expect(rows.slice(at + 1, at + 4).map((r) => r[0]!.text).sort()).toEqual(['Buddhism', 'Catholicism', 'Islam']);
    expect(rows.slice(18).map((r) => r[0]!.text)).toEqual(expect.arrayContaining(['Music', 'Dancing', 'Art']));
    const firstBand = rows.findIndex((r, i) => i > 14 && r[0]?.kind === 'band');
    expect(rows.slice(18, firstBand).map((r) => r[0]!.text)).not.toContain('Buddhism');
  });

  it('starts the subject list on a new page with the headings repeated', () => {
    const [sheet] = timetableSheets(pick([C.c6b]), { ...en, orientation: 'portrait' });
    expect(sheet!.print).toEqual({ titleRows: 3, titleCols: 0, orientation: 'portrait', pageStarts: [17] });
    expect(timetableSheets(pick([C.c6b]), en)[0]!.print!.orientation).toBe('landscape');
  });

  it('keeps a teacher timetable on one page', () => {
    const sheet = timetableSheets({ classes: [], teachers: snaps.teachers.slice(0, 1) }, en)[0]!;
    expect(sheet.print).toEqual({ titleRows: 3, titleCols: 0, orientation: 'landscape', pageStarts: [] });
  });

  it('adds no subject list to a teacher sheet', () => {
    const perera = snaps.teachers.filter((t) => t.teacherId === T.perera);
    const rows = timetableSheets({ classes: [], teachers: perera }, en)[0]!.rows;
    expect(rows.some((r) => r[0]?.text === 'Subject')).toBe(false);
  });

  it('leaves empty slots free and missing days blank', () => {
    const sixC = timetableSheets(pick([C.c6c]), en)[0]!.rows;
    const end = sixC.findIndex((r, i) => i > 4 && r.length === 0);
    const last = sixC[(end === -1 ? sixC.length : end) - 1]!;
    expect(last[1]).toEqual({ text: '', kind: 'free' });
    expect(last[5]).toEqual({ text: '', kind: 'none' });
  });

  it('adds each day\'s own time when a period runs at different times across the week', () => {
    const sixB = snaps.classes.find((c) => c.classId === C.c6b)!;
    const friday = sixB.rows[4].map((r) => (r.type === 'period' && r.start === '07:45' ? { ...r, start: '08:00', end: '08:45' } : r));
    const rows = timetableSheets({ classes: [{ ...sixB, rows: { ...sixB.rows, 4: friday } }], teachers: [] }, en)[0]!.rows;
    expect(rows[5]![0]!.text).toBe('1\n07:45–08:30');
    expect(rows[5]![1]!.text).toBe('07:45–08:30\nMathematics');
    expect(rows[5]![5]!.text.split('\n')[0]).toBe('08:00–08:45');
    expect(rows[6]![1]!.text.split('\n')[0]).toBe('Science');
  });

  it('writes Sinhala names when the language is Sinhala', () => {
    const rows = timetableSheets(pick([C.c6b]), { ...en, lang: 'si' })[0]!.rows;
    expect(rows[0]![0]!.text).toBe('සිරිපුර මධ්‍ය විද්‍යාලය');
    expect(rows[5]![1]!.text.split('\n')[0]).toBe('ගණිතය');
  });

  it('builds teacher sheets with class and full subject name', () => {
    const perera = snaps.teachers.filter((t) => t.teacherId === T.perera);
    const [sheet] = timetableSheets({ classes: [], teachers: perera }, en);
    expect(sheet!.name).toBe(`${perera[0]!.name} (${perera[0]!.staffId})`.slice(0, 31));
    expect(sheet!.rows[1]![0]!.text).toBe(`${perera[0]!.name} · ${perera[0]!.staffId}`);
    expect(sheet!.rows[5]![1]).toEqual({ text: '6B\nMathematics', kind: 'lesson', fill: '#D4ECEA' });
  });

  it('puts classes first, then teachers', () => {
    const sheets = timetableSheets({ classes: snaps.classes.slice(0, 2), teachers: snaps.teachers.slice(0, 1) }, en);
    expect(sheets).toHaveLength(3);
    expect(sheets[2]!.rows[1]![0]!.kind).toBe('title');
  });
});

describe('uniqueSheetNames', () => {
  it('drops characters Excel refuses and keeps names within 31', () => {
    const [a, b] = uniqueSheetNames([{ base: 'A/L: Science [1]?' }, { base: 'Mrs. Kumudu Wickramasinghe-Jayawardena', suffix: 'SCC-0001' }]);
    expect(a).toBe('A L Science 1');
    expect(b!.length).toBeLessThanOrEqual(31);
    expect(b!.endsWith(' (SCC-0001)')).toBe(true);
  });

  it('trims leading and trailing quotes, which Excel refuses', () => {
    expect(uniqueSheetNames([{ base: "''6A'" }, { base: "'".repeat(5000) }])).toEqual(['6A', 'Sheet 2']);
  });

  it('numbers repeats, ignoring case', () => {
    expect(uniqueSheetNames([{ base: '6A' }, { base: '6a' }, { base: '6A' }])).toEqual(['6A', '6a 2', '6A 3']);
  });

  it('falls back when a name is empty', () => {
    expect(uniqueSheetNames([{ base: '???' }])).toEqual(['Sheet 1']);
  });
});
