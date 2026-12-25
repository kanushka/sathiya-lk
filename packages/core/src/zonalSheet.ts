// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { chooseSnapshots, uniqueSheetNames, type SheetCell, type Orientation, type SheetCellKind, type TimetableSheet } from './exportSheet';
import { activityName, pickName } from './names';
import type { ClassSnapshot, SnapshotCell, TeacherSnapshot } from './publish';
import { staffNumber, teacherCode } from './staff';
import { PRIMARY_GRADE_MAX } from './staffing';
import type { DayIndex, Entry, Lang, SchoolContext, Subject, Teacher, TemplateRow } from './types';

export interface ZonalText {
  days: readonly [string, string, string, string, string];
  day: string;
  period: string;
  time: string;
  free: string;
  interval: string;
  teacherListSheet: string;
  teacherSheet: string;
  gradeSheet: (grade: number) => string;
  teacherListTitle: (year: string) => string;
  teacherTitle: (year: string) => string;
  gradeTitle: (grade: number, year: string) => string;
  staffNo: string;
  name: string;
  code: string;
  teacher: string;
  subject: string;
  classTeacher: string;
}

export interface ZonalInput {
  ctx: SchoolContext;
  entries: Entry[];
  snaps: { classes: ClassSnapshot[]; teachers: TeacherSnapshot[] };
}

export interface ZonalOptions {
  lang: Lang;
  text: ZonalText;
  orientation?: Orientation;
}

type Row = (SheetCell | null)[];

const PORTRAIT_DAYS = 3;
const days = ({ orientation = 'landscape' }: ZonalOptions, landscapeDays: 1 | 2) => ({ orientation, daysPerPage: orientation === 'portrait' ? PORTRAIT_DAYS : landscapeDays }) as const;

const DAYS: DayIndex[] = [0, 1, 2, 3, 4];
const byNumber = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function joinedClassText(names: readonly string[]): string {
  const grade = /^\d+/.exec(names[0] ?? '')?.[0];
  const shared = names.length > 1 && grade !== undefined && names.every((n) => /^\d+/.exec(n)?.[0] === grade && n.slice(grade.length).trim() !== '');
  return shared ? [names[0]!, ...names.slice(1).map((n) => n.slice(grade.length).trim())].join('/') : names.join('/');
}

const spanning = (text: string, kind: SheetCellKind, width: number): Row => [{ text, kind, ...(width > 1 ? { span: width } : {}) }, ...Array<null>(Math.max(0, width - 1)).fill(null)];

function rowLabel(row: TemplateRow, lang: Lang, text: ZonalText): string {
  return activityName(row, lang) || (row.type === 'interval' ? text.interval : '');
}

function periodNumber(rows: TemplateRow[], index: number): number {
  return rows.slice(0, index + 1).filter((r) => r.type === 'period').length;
}

function cellsBySlot(cells: SnapshotCell[]): Map<string, SnapshotCell[]> {
  const out = new Map<string, SnapshotCell[]>();
  for (const c of cells) {
    const key = `${c.day}-${c.period}`;
    out.set(key, [...(out.get(key) ?? []), c]);
  }
  return out;
}

const rowTime = (row: TemplateRow) => `${row.start}–${row.end}`;

/** The time most classes use in a row. Lesson times win over breaks, because the period number sits next to it. */
function commonTime(rows: (TemplateRow | undefined)[]): string {
  const present = rows.filter((r) => r !== undefined);
  const periods = present.filter((r) => r.type === 'period');
  const counts = new Map<string, number>();
  for (const r of periods.length ? periods : present) counts.set(rowTime(r), (counts.get(rowTime(r)) ?? 0) + 1);
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best), ['', 0])[0];
}

function slotCell(cells: SnapshotCell[] | undefined, text: ZonalText, lessonText: (c: SnapshotCell) => string): SheetCell {
  return cells?.length ? { text: cells.map(lessonText).join('\n'), kind: 'lesson' } : { text: text.free, kind: 'free' };
}

function body(
  dayRows: (d: DayIndex) => TemplateRow[][],
  opts: ZonalOptions,
  columnCell: (col: number, d: DayIndex, rows: TemplateRow[], i: number) => SheetCell,
  { times = false }: { times?: boolean } = {},
): Row[] {
  const { lang, text } = opts;
  const out: Row[] = [];
  for (const d of DAYS) {
    const columns = dayRows(d);
    const count = Math.max(0, ...columns.map((r) => r.length));
    for (let i = 0; i < count; i++) {
      const dayCell: SheetCell | null = i === 0 ? { text: text.days[d], kind: 'period', rowSpan: count } : null;
      const here = columns.map((rows) => rows[i]);
      const first = here[0];
      if (first && first.type !== 'period' && here.every((r) => r && r.type === first.type && r.start === first.start && r.end === first.end && rowLabel(r, lang, text) === rowLabel(first, lang, text))) {
        const label = rowLabel(first, lang, text);
        out.push(
          times
            ? [dayCell, { text: '', kind: 'band' }, { text: rowTime(first), kind: 'band' }, ...spanning(label, 'band', columns.length)]
            : [dayCell, ...spanning(label, 'band', 1 + columns.length)],
        );
        continue;
      }
      const labelCol = columns.findIndex((rows) => rows[i]?.type === 'period');
      const period: SheetCell = { text: labelCol < 0 ? '' : String(periodNumber(columns[labelCol]!, i)), kind: 'period' };
      const time = times ? commonTime(here) : '';
      const withOwnTime = (cell: SheetCell, row: TemplateRow): SheetCell => (times && rowTime(row) !== time ? { ...cell, text: `${cell.text}\n${rowTime(row)}` } : cell);
      out.push([
        dayCell,
        period,
        ...(times ? [{ text: time, kind: 'period' } satisfies SheetCell] : []),
        ...columns.map((rows, col): SheetCell => {
          const row = rows[i];
          if (!row) return { text: '', kind: 'none' };
          if (row.type !== 'period') return withOwnTime({ text: rowLabel(row, lang, text), kind: 'activity' }, row);
          return withOwnTime(columnCell(col, d, rows, i), row);
        }),
      ]);
    }
  }
  return out;
}

function teacherListSheet(teachers: Teacher[], ctx: SchoolContext, year: string, opts: ZonalOptions): Omit<TimetableSheet, 'name'> {
  const { lang, text } = opts;
  const prefix = ctx.school.staffPrefix;
  return {
    rows: [
      spanning(pickName(ctx.school, lang), 'school', 3),
      spanning(text.teacherListTitle(year), 'title', 3),
      [],
      [text.staffNo, text.name, text.code].map((t): SheetCell => ({ text: t, kind: 'head' })),
      ...teachers.map((t) => [staffNumber(prefix, t.staffId), teacherName(t, lang), codeOf(t, prefix)].map((v): SheetCell => ({ text: v, kind: 'lesson' }))),
    ],
    columns: [10, 36, 12],
    print: { titleRows: 4, titleCols: 0, orientation: 'portrait', pageStarts: [] },
  };
}

function teacherName(t: Teacher, lang: Lang): string {
  return pickName({ nameEn: t.name, ...(t.nameSi === undefined ? {} : { nameSi: t.nameSi }) }, lang);
}

function codeOf(t: Teacher, prefix: string): string {
  return teacherCode(t) || staffNumber(prefix, t.staffId);
}

function subjectName(subjects: Map<string, Subject>, id: string | undefined, lang: Lang): string {
  const subject = id === undefined ? undefined : subjects.get(id);
  return subject ? pickName(subject, lang) : '';
}

function bySubjectTaught(teachers: Teacher[], ctx: SchoolContext, entries: Entry[]): Teacher[] {
  const subjectOrder = new Map(ctx.subjects.map((s, i) => [s.id, i]));
  const counts = new Map<string, Map<string, number>>();
  for (const e of entries) {
    for (const l of e.lessons) {
      if (l.teacherId === null || !subjectOrder.has(l.subjectId)) continue;
      const own = counts.get(l.teacherId) ?? new Map<string, number>();
      own.set(l.subjectId, (own.get(l.subjectId) ?? 0) + 1);
      counts.set(l.teacherId, own);
    }
  }
  const mainSubject = (t: Teacher): number => {
    const own = counts.get(t.id) ?? new Map<string, number>();
    const candidates = [...new Set([...t.subjectIds, ...own.keys()])].filter((id) => subjectOrder.has(id));
    const best = candidates.reduce<string | undefined>((a, b) => (a === undefined || (own.get(b) ?? 0) > (own.get(a) ?? 0) ? b : a), undefined);
    return best === undefined ? Number.MAX_SAFE_INTEGER : subjectOrder.get(best)!;
  };
  const rank = new Map(teachers.map((t) => [t.id, t.isPrimary ? -1 : mainSubject(t)]));
  return teachers.map((t, i) => ({ t, i })).sort((a, b) => rank.get(a.t.id)! - rank.get(b.t.id)! || a.i - b.i).map(({ t }) => t);
}

function teacherTimetableSheet(teachers: Teacher[], input: ZonalInput, title: string, opts: ZonalOptions): Omit<TimetableSheet, 'name'> {
  const { ctx, snaps } = input;
  const { lang, text } = opts;
  const prefix = ctx.school.staffPrefix;
  const subjects = new Map(ctx.subjects.map((s) => [s.id, s]));
  const width = 2 + teachers.length;
  const primary = teachers.filter((t) => t.isPrimary).length;
  const classNames = new Map(ctx.classes.map((c) => [c.id, c.name]));
  const snapOf = new Map(snaps.teachers.map((s) => [s.teacherId, s]));
  const slots = teachers.map((t) => cellsBySlot(snapOf.get(t.id)?.cells ?? []));
  const weekRows = snaps.teachers[0]?.rows;

  const header = (label: string, values: string[]): Row => [{ text: label, kind: 'head', span: 2 }, null, ...values.map((v): SheetCell => ({ text: v, kind: 'head' }))];
  const subjectsOf = (t: Teacher) => t.subjectIds.flatMap((id) => subjects.get(id)?.short || []).join('/') || text.free;
  const classesOf = (t: Teacher) =>
    ctx.classes
      .filter((c) => c.classTeacherId === t.id)
      .map((c) => c.name)
      .sort(byNumber)
      .join('/') || text.free;
  const lesson = (c: SnapshotCell) => {
    const name = subjectName(subjects, c.subjectId, lang) || (lang === 'si' && c.subSi) || c.sub;
    const names = c.classIds ? c.classIds.map((id) => classNames.get(id) ?? id) : c.title.split('+');
    return `${joinedClassText(names.sort(byNumber))} ${name}`;
  };

  return {
    rows: [
      spanning(title, 'title', width),
      header(text.teacher, teachers.map((t) => `${staffNumber(prefix, t.staffId)} ${codeOf(t, prefix)}`)),
      header(text.subject, teachers.map(subjectsOf)),
      header(text.classTeacher, teachers.map(classesOf)),
      ...body(
        (d) => teachers.map(() => weekRows?.[d] ?? []),
        opts,
        (col, d, rows, i) => slotCell(slots[col]!.get(`${d}-${periodNumber(rows, i)}`), text, lesson),
      ),
    ],
    columns: [14, 8, ...teachers.map(() => 16)],
    print: { titleRows: 4, titleCols: 2, ...days(opts, 1), columnGroups: [primary, teachers.length - primary].filter((n) => n > 0) },
  };
}

function gradeSheet(classes: ClassSnapshot[], input: ZonalInput, title: string, opts: ZonalOptions): Omit<TimetableSheet, 'name'> {
  const { ctx } = input;
  const { lang, text } = opts;
  const prefix = ctx.school.staffPrefix;
  const subjects = new Map(ctx.subjects.map((s) => [s.id, s]));
  const teachers = new Map(ctx.teachers.map((t) => [t.id, t]));
  const entries = new Map(input.entries.map((e) => [e.id, e]));
  const slots = classes.map((c) => cellsBySlot(c.cells));
  const code = (id: string | null) => {
    const t = id === null ? undefined : teachers.get(id);
    return t ? codeOf(t, prefix) : '';
  };

  const classTeacherIds = new Map(ctx.classes.map((c) => [c.id, c.classTeacherId ?? null]));
  const headText = (c: ClassSnapshot) => [c.className, code(classTeacherIds.get(c.classId) ?? null)].filter(Boolean).join('\n');

  const lesson = (cls: ClassSnapshot) => (c: SnapshotCell) => {
    const e = c.entryId === undefined ? undefined : entries.get(c.entryId);
    const classTeacherId = classTeacherIds.get(cls.classId) ?? null;
    const byClassTeacher = cls.gradeNumber <= PRIMARY_GRADE_MAX && classTeacherId !== null && !!e && e.lessons.every((l) => l.teacherId === classTeacherId);
    if (c.isGroup && e) {
      const names = [...new Set(e.lessons.map((l) => subjectName(subjects, l.subjectId, lang)))].filter(Boolean).join('/');
      const codes = byClassTeacher ? '' : [...new Set(e.lessons.map((l) => code(l.teacherId)))].filter(Boolean).map((k) => `(${k})`).join(' ');
      return codes ? `${names}\n${codes}` : names;
    }
    const name = subjectName(subjects, c.subjectId, lang) || (lang === 'si' && c.titleSi) || c.title;
    const k = byClassTeacher ? '' : code(e?.lessons[0]?.teacherId ?? null);
    return k ? `${name}\n${k}` : name;
  };

  return {
    rows: [
      spanning(title, 'title', 3 + classes.length),
      [text.day, text.period, text.time, ...classes.map(headText)].map((t): SheetCell => ({ text: t, kind: 'head' })),
      ...body(
        (d) => classes.map((c) => c.rows[d] ?? []),
        opts,
        (col, d, rows, i) => slotCell(slots[col]!.get(`${d}-${periodNumber(rows, i)}`), text, lesson(classes[col]!)),
        { times: true },
      ),
    ],
    columns: [12, 8, 13, ...classes.map(() => 20)],
    print: { titleRows: 2, titleCols: 3, ...days(opts, 2) },
  };
}

export function zonalSheets(input: ZonalInput, opts: ZonalOptions): TimetableSheet[] {
  const { ctx } = input;
  const { lang, text } = opts;
  const { classes } = chooseSnapshots(input.snaps, { kind: 'zonal' });
  const year = input.snaps.classes[0]?.yearLabel ?? input.snaps.teachers[0]?.yearLabel ?? '';
  const school = pickName(ctx.school, lang);
  const prefix = ctx.school.staffPrefix;
  const teachers = [...ctx.teachers].sort((a, b) => byNumber(staffNumber(prefix, a.staffId), staffNumber(prefix, b.staffId)) || byNumber(a.staffId, b.staffId));
  const grades = [...new Set(classes.map((c) => c.gradeNumber))];

  const sheets: { base: string; sheet: Omit<TimetableSheet, 'name'> }[] = [{ base: text.teacherListSheet, sheet: teacherListSheet(teachers, ctx, year, opts) }];
  if (teachers.length) sheets.push({ base: text.teacherSheet, sheet: teacherTimetableSheet(bySubjectTaught(teachers, ctx, input.entries), input, `${school} · ${text.teacherTitle(year)}`, opts) });
  for (const g of grades) {
    sheets.push({ base: text.gradeSheet(g), sheet: gradeSheet(classes.filter((c) => c.gradeNumber === g), input, `${school} · ${text.gradeTitle(g, year)}`, opts) });
  }
  const names = uniqueSheetNames(sheets.map((s) => ({ base: s.base })));
  return sheets.map((s, i) => ({ name: names[i]!, ...s.sheet }));
}
