// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { activityName, pickName, teacherDisplayName } from './names';
import type { ClassSnapshot, SnapshotCell, TeacherSnapshot } from './publish';
import type { DayIndex, Entry, Lang, Subject, Teacher, TemplateRow } from './types';

export type ExportChoice =
  | { kind: 'classes' }
  | { kind: 'teachers' }
  | { kind: 'grades'; grades: readonly number[] }
  | { kind: 'someTeachers'; teacherIds: readonly string[] }
  | { kind: 'zonal' };

export type SheetCellKind = 'school' | 'title' | 'subtitle' | 'head' | 'period' | 'lesson' | 'free' | 'activity' | 'band' | 'none';

export interface SheetCell {
  text: string;
  kind: SheetCellKind;
  fill?: string;
  /** Columns this cell covers. The covered cells to its right are null. */
  span?: number;
  /** Rows this cell covers. The covered cells below it are null. */
  rowSpan?: number;
}

export type Orientation = 'portrait' | 'landscape';

export interface SheetPrint {
  titleRows: number;
  titleCols: number;
  orientation: Orientation;
  /** Splits the sheet into printed pages of this many days. */
  daysPerPage?: 1 | 2 | 3;
  /** Columns after the title columns, in groups that each start on a new page. */
  columnGroups?: number[];
  /** Rows, counted from 0, that each start a new page, in a sheet where every page is fitted to the paper. */
  pageStarts?: number[];
}

export interface TimetableSheet {
  name: string;
  rows: (SheetCell | null)[][];
  columns?: number[];
  print?: SheetPrint;
}

export interface SheetText {
  days: readonly [string, string, string, string, string];
  period: string;
  classTitle: (grade: number, name: string) => string;
  teacherTitle: (name: string, staffId: string) => string;
  subtitle: (year: string) => string;
  classTeacher: (name: string) => string;
  interval: (start: string, end: string) => string;
  joined: (classes: string) => string;
  cellTime: (subject: string, time: string) => string;
  subject: string;
  teacher: string;
}

export interface SheetOptions {
  lang: Lang;
  text: SheetText;
  subjects: readonly Subject[];
  teachers: readonly Teacher[];
  entries: readonly Entry[];
  orientation?: Orientation;
}

const DAYS: DayIndex[] = [0, 1, 2, 3, 4];
export const SHEET_COLUMNS = DAYS.length + 1;

const byNumber = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function chooseSnapshots(snaps: { classes: ClassSnapshot[]; teachers: TeacherSnapshot[] }, choice: ExportChoice): { classes: ClassSnapshot[]; teachers: TeacherSnapshot[] } {
  const classes = [...snaps.classes].sort((a, b) => a.gradeNumber - b.gradeNumber || byNumber(a.className, b.className));
  const teachers = [...snaps.teachers].sort((a, b) => a.name.localeCompare(b.name) || byNumber(a.staffId, b.staffId));
  switch (choice.kind) {
    case 'classes':
      return { classes, teachers: [] };
    case 'teachers':
      return { classes: [], teachers };
    case 'grades':
      return { classes: classes.filter((c) => choice.grades.includes(c.gradeNumber)), teachers: [] };
    case 'someTeachers':
      return { classes: [], teachers: teachers.filter((t) => choice.teacherIds.includes(t.teacherId)) };
    case 'zonal':
      return { classes, teachers };
  }
}

function periodNumber(rows: TemplateRow[], index: number): number {
  return rows.slice(0, index + 1).filter((r) => r.type === 'period').length;
}

function sameFill(cells: SnapshotCell[]): string | undefined {
  const first = cells[0]?.color;
  return first && cells.every((c) => c.color === first) ? first : undefined;
}

type Snap = { kind: 'class'; snapshot: ClassSnapshot } | { kind: 'teacher'; snapshot: TeacherSnapshot };

function lessonText(snap: Snap, c: SnapshotCell, row: TemplateRow, stacked: boolean, opts: SheetOptions, subjects: Map<string, Subject>): string {
  const { lang, text } = opts;
  const subject = c.subjectId === undefined ? undefined : subjects.get(c.subjectId);
  if (snap.kind === 'teacher') {
    const names = c.title.split('+').sort(byNumber).join('+');
    const classes = c.isGroup || c.title.includes('+') ? text.joined(names) : names;
    const name = (subject && pickName(subject, lang)) || (lang === 'si' && c.subSi) || c.sub;
    const showTime = stacked || c.start !== row.start || c.end !== row.end;
    return `${classes}\n${showTime ? text.cellTime(name, `${c.start}–${c.end}`) : name}`;
  }
  return c.isGroup || !subject ? (lang === 'si' && c.titleSi) || c.title : pickName(subject, lang);
}

function grid(snap: Snap, opts: SheetOptions): (SheetCell | null)[][] {
  const { lang, text } = opts;
  const subjects = new Map(opts.subjects.map((s) => [s.id, s]));
  const rows = snap.snapshot.rows;
  const rowLabel = (r: TemplateRow) => {
    const name = activityName(r, lang);
    return name ? `${name} · ${r.start} – ${r.end}` : text.interval(r.start, r.end);
  };
  const byKey = new Map<string, SnapshotCell[]>();
  for (const c of snap.snapshot.cells) {
    const key = `${c.day}-${c.period}`;
    byKey.set(key, [...(byKey.get(key) ?? []), c]);
  }

  const out: (SheetCell | null)[][] = [];
  const rowCount = Math.max(...DAYS.map((d) => rows[d]?.length ?? 0));
  for (let i = 0; i < rowCount; i++) {
    const present = DAYS.flatMap((d) => (rows[d]?.[i] ? [{ d, row: rows[d]![i]! }] : []));
    const first = present[0]?.row;
    if (!first) continue;
    const labelDay = present.find((p) => p.row.type === 'period');
    if (!labelDay && present.length === DAYS.length && present.every((p) => rowLabel(p.row) === rowLabel(first))) {
      out.push([{ text: rowLabel(first), kind: 'band', span: SHEET_COLUMNS }, ...DAYS.map(() => null)]);
      continue;
    }
    const sameTimes = !labelDay || present.every((p) => p.row.start === labelDay.row.start && p.row.end === labelDay.row.end);
    const line: (SheetCell | null)[] = [
      labelDay ? { text: `${periodNumber(rows[labelDay.d]!, i)}\n${labelDay.row.start}–${labelDay.row.end}`, kind: 'period' } : { text: '', kind: 'period' },
    ];
    for (const d of DAYS) {
      const row = rows[d]?.[i];
      if (!row) {
        line.push({ text: '', kind: 'none' });
        continue;
      }
      if (row.type !== 'period') {
        line.push({ text: rowLabel(row), kind: 'activity' });
        continue;
      }
      const cells = byKey.get(`${d}-${periodNumber(rows[d]!, i)}`) ?? [];
      const stacked = cells.length > 1;
      const fill = sameFill(cells);
      const time = sameTimes ? [] : [`${row.start}–${row.end}`];
      line.push(
        cells.length === 0
          ? { text: time.join(''), kind: 'free' }
          : { text: [...time, cells.map((c) => lessonText(snap, c, row, stacked, opts, subjects)).join('\n\n')].join('\n'), kind: 'lesson', ...(fill ? { fill } : {}) },
      );
    }
    out.push(line);
  }
  return out;
}

const spanning = (text: string, kind: SheetCellKind): (SheetCell | null)[] => [{ text, kind, span: SHEET_COLUMNS }, ...DAYS.map(() => null)];

const TITLE_ROWS = 3;
const LIST_GAP = 3;

function snapshotSheet(snap: Snap, opts: SheetOptions): Omit<TimetableSheet, 'name'> {
  const { lang, text } = opts;
  const s = snap.snapshot;
  const title =
    snap.kind === 'class'
      ? text.classTitle(snap.snapshot.gradeNumber, snap.snapshot.className)
      : text.teacherTitle((lang === 'si' && snap.snapshot.nameSi) || snap.snapshot.name, snap.snapshot.staffId);
  const classTeacher = snap.kind === 'class' ? (lang === 'si' && snap.snapshot.classTeacherSi) || snap.snapshot.classTeacher : undefined;
  const subtitle = [text.subtitle(s.yearLabel), classTeacher ? text.classTeacher(classTeacher) : ''].filter(Boolean).join(' · ');
  const rows: (SheetCell | null)[][] = [
    spanning(pickName(s.schoolName, lang), 'school'),
    spanning(title, 'title'),
    spanning(subtitle, 'subtitle'),
    [],
    [{ text: text.period, kind: 'head' }, ...DAYS.map((d): SheetCell => ({ text: text.days[d], kind: 'head' }))],
    ...grid(snap, opts),
  ];
  const list = snap.kind === 'class' ? subjectList(snap.snapshot, opts) : [];
  const gap = list.length ? Array.from({ length: LIST_GAP }, () => []) : [];
  return {
    rows: [...rows, ...gap, ...list],
    print: { titleRows: TITLE_ROWS, titleCols: 0, orientation: opts.orientation ?? 'landscape', pageStarts: list.length ? [rows.length + LIST_GAP] : [] },
  };
}

const LIST_SPAN = SHEET_COLUMNS / 2;

function subjectList(cls: ClassSnapshot, opts: SheetOptions): (SheetCell | null)[][] {
  const { lang, text } = opts;
  const order = new Map(opts.subjects.map((s, i) => [s.id, i]));
  const subjects = new Map(opts.subjects.map((s) => [s.id, s]));
  const teachers = new Map(opts.teachers.map((t) => [t.id, t]));
  const groupNames = new Map(cls.cells.flatMap((c) => (c.isGroup && c.entryId !== undefined ? [[c.entryId, (lang === 'si' && c.titleSi) || c.title]] : [])));
  type Pair = { subjectId: string; subject: string; teacher: string };
  const sections = new Map<string, Map<string, Pair>>();
  for (const e of opts.entries) {
    if (!e.classIds.includes(cls.classId)) continue;
    const section = e.groupKey === undefined ? '' : (groupNames.get(e.id) ?? e.groupKey);
    const pairs = sections.get(section) ?? new Map<string, Pair>();
    if (e.lessons.length) sections.set(section, pairs);
    for (const l of e.lessons) {
      const subject = subjects.get(l.subjectId);
      const teacher = l.teacherId === null ? undefined : teachers.get(l.teacherId);
      const row = { subjectId: l.subjectId, subject: subject ? pickName(subject, lang) : '', teacher: teacher ? teacherDisplayName(teacher, lang) : '' };
      pairs.set(`${l.subjectId}|${row.teacher}`, row);
    }
  }
  if (!sections.size) return [];
  const sorted = (pairs: Map<string, Pair>) =>
    [...pairs.values()].sort((a, b) => (order.get(a.subjectId) ?? Infinity) - (order.get(b.subjectId) ?? Infinity) || a.subject.localeCompare(b.subject) || a.teacher.localeCompare(b.teacher));
  const pair = (left: string, right: string, kind: SheetCellKind): (SheetCell | null)[] => [
    { text: left, kind, span: LIST_SPAN },
    ...Array<null>(LIST_SPAN - 1).fill(null),
    { text: right, kind, span: LIST_SPAN },
    ...Array<null>(LIST_SPAN - 1).fill(null),
  ];
  const names = [...sections.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return [
    pair(text.subject, text.teacher, 'head'),
    ...names.flatMap((name) => [...(name ? [spanning(name, 'band')] : []), ...sorted(sections.get(name)!).map((r) => pair(r.subject, r.teacher, 'lesson'))]),
  ];
}

const NAME_MAX = 31;

function trimQuotes(name: string): string {
  let start = 0;
  let end = name.length;
  while (start < end && name[start] === "'") start++;
  while (end > start && name[end - 1] === "'") end--;
  return name.slice(start, end);
}

function cleanName(raw: string): string {
  return trimQuotes(raw.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim());
}

function fit(base: string, suffix: string): string {
  const room = NAME_MAX - suffix.length;
  const head = [...base];
  return (head.length > room ? head.slice(0, room).join('').trimEnd() : base) + suffix;
}

/** Excel sheet names: at most 31 characters, none of : \ / ? * [ ], unique ignoring case. */
export function uniqueSheetNames(raw: readonly { base: string; suffix?: string }[]): string[] {
  const used = new Set<string>();
  return raw.map(({ base, suffix = '' }, i) => {
    const b = cleanName(base) || `Sheet ${i + 1}`;
    const s = suffix ? ` (${cleanName(suffix)})` : '';
    let name = fit(b, s);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = fit(b, `${s} ${n}`);
    used.add(name.toLowerCase());
    return name;
  });
}

export function timetableSheets(chosen: { classes: ClassSnapshot[]; teachers: TeacherSnapshot[] }, opts: SheetOptions): TimetableSheet[] {
  const snaps: Snap[] = [...chosen.classes.map((snapshot): Snap => ({ kind: 'class', snapshot })), ...chosen.teachers.map((snapshot): Snap => ({ kind: 'teacher', snapshot }))];
  const names = uniqueSheetNames(
    snaps.map((s) =>
      s.kind === 'class' ? { base: s.snapshot.className } : { base: (opts.lang === 'si' && s.snapshot.nameSi) || s.snapshot.name, suffix: s.snapshot.staffId },
    ),
  );
  return snaps.map((s, i) => ({ name: names[i]!, ...snapshotSheet(s, opts) }));
}
