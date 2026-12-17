// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import {
  buildSnapshots,
  classPlacement,
  teacherDayLoad,
  teacherDisplayName,
  warnings,
  type Bilingual,
  type ClassSnapshot,
  type DayIndex,
  type Entry,
  type Lang,
  type ReliefDay,
  type ReliefStats,
  type SchoolContext,
  type SnapshotCell,
  type Teacher,
  type Year,
} from '@sathiya/core';

const DAYS: DayIndex[] = [0, 1, 2, 3, 4];

export interface SubjectLeft {
  key: string;
  name: Bilingual;
  placed: number;
  needed: number;
  unit: 'periods' | 'minutes';
  classesLeft: number;
}

export function subjectsLeft(ctx: SchoolContext, entries: Entry[]): { left: SubjectLeft[]; done: SubjectLeft[] } {
  const subjects = new Map(ctx.subjects.map((s) => [s.id, s]));
  const byKey = new Map<string, SubjectLeft>();
  for (const cls of ctx.classes) {
    for (const row of classPlacement(cls, entries, ctx).rows) {
      if (row.needed <= 0) continue;
      const item = row.item;
      const id = item.kind === 'subject' ? `s:${item.subjectId}` : `g:${item.nameEn}`;
      const name = item.kind === 'subject' ? subjects.get(item.subjectId) : item;
      if (!name) continue;
      const key = `${id}|${row.unit}`;
      const acc = byKey.get(key) ?? { key, name, placed: 0, needed: 0, unit: row.unit, classesLeft: 0 };
      acc.placed += Math.min(row.placed, row.needed);
      acc.needed += row.needed;
      if (row.placed < row.needed) acc.classesLeft += 1;
      byKey.set(key, acc);
    }
  }
  const all = [...byKey.values()];
  const left = all
    .filter((s) => s.placed < s.needed)
    .sort((a, b) => a.placed / a.needed - b.placed / b.needed || b.needed - b.placed - (a.needed - a.placed));
  return { left, done: all.filter((s) => s.placed >= s.needed) };
}

export type LoadStatus = 'over' | 'under' | 'none' | 'ok';

export interface TeacherLoadRow {
  teacher: Teacher;
  periods: number;
  max: number;
  status: LoadStatus;
}

export function teacherLoads(ctx: SchoolContext, entries: Entry[]): TeacherLoadRow[] {
  const over = new Set(warnings(entries, ctx).filter((w) => w.kind === 'over-limit').map((w) => w.refId));
  return ctx.teachers
    .map((teacher): TeacherLoadRow => {
      const periods = DAYS.reduce<number>((n, d) => n + teacherDayLoad(teacher.id, d, entries, ctx), 0);
      const max = teacher.maxPerDay * DAYS.length;
      const status: LoadStatus =
        over.has(teacher.id) || periods > max
          ? 'over'
          : periods === 0
            ? 'none'
            : teacher.minPerWeek !== undefined && periods < teacher.minPerWeek
              ? 'under'
              : 'ok';
      return { teacher, periods, max, status };
    })
    .sort((a, b) => b.periods - a.periods || a.teacher.name.localeCompare(b.teacher.name));
}

const pickPerson = (n: { en: string; si?: string } | undefined, lang: Lang) => (n ? (lang === 'si' && n.si) || n.en : '');

export interface ReliefSlot {
  period: number;
  classes: string;
  coveredBy: string | null;
}

export interface AbsentTeacher {
  teacherId: string;
  name: string;
  type: ReliefDay['leaves'][number]['type'];
  slots: ReliefSlot[];
}

export interface ReliefToday {
  absent: AbsentTeacher[];
  covered: number;
  open: number;
}

export function reliefToday(ctx: SchoolContext, day: ReliefDay | null, lang: Lang): ReliefToday {
  if (!day) return { absent: [], covered: 0, open: 0 };
  const className = (id: string) => ctx.classes.find((c) => c.id === id)?.name ?? id;
  const nameOf = (id: string) => {
    const t = ctx.teachers.find((x) => x.id === id);
    return pickPerson(day.names[id], lang) || (t ? teacherDisplayName(t, lang) : id);
  };
  const absent = day.leaves.map(
    (leave): AbsentTeacher => ({
      teacherId: leave.teacherId,
      name: nameOf(leave.teacherId),
      type: leave.type,
      slots: day.reliefs
        .filter((r) => r.absentTeacherId === leave.teacherId)
        .sort((a, b) => a.period - b.period)
        .map((r) => ({
          period: r.period,
          classes: r.classIds.map(className).join('+'),
          coveredBy: r.reliefTeacherId === null ? null : nameOf(r.reliefTeacherId),
        })),
    }),
  );
  const covered = day.reliefs.filter((r) => r.reliefTeacherId !== null).length;
  return { absent, covered, open: day.reliefs.length - covered };
}

export interface ReliefLeader {
  teacher: Teacher;
  count: number;
}

export function reliefLeaders(ctx: SchoolContext, stats: ReliefStats, limit = 6): { rows: ReliefLeader[]; average: number } {
  const all = ctx.teachers.map((teacher) => ({ teacher, count: stats.counts[teacher.id] ?? 0 }));
  const total = all.reduce((n, r) => n + r.count, 0);
  const rows = all
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.teacher.name.localeCompare(b.teacher.name))
    .slice(0, limit);
  return { rows, average: all.length ? Math.round((total / all.length) * 10) / 10 : 0 };
}

const cellSig = (c: SnapshotCell) => [c.title, c.sub, c.subjectId ?? '', c.start, c.end, (c.otherClasses ?? []).join('+')].join('|');

function slots(cells: SnapshotCell[]): Map<string, string> {
  const out = new Map<string, string[]>();
  for (const c of cells) {
    const k = `${c.day}|${c.period}`;
    out.set(k, [...(out.get(k) ?? []), cellSig(c)]);
  }
  return new Map([...out].map(([k, v]) => [k, v.sort().join('\n')]));
}

export interface ClassChange {
  classId: string;
  className: string;
  periods: number;
}

export function unpublishedChanges(ctx: SchoolContext, entries: Entry[], year: Year, published: ClassSnapshot[]): ClassChange[] {
  const before = new Map(published.map((s) => [s.classId, slots(s.cells)]));
  const out: ClassChange[] = [];
  for (const snap of buildSnapshots(ctx, entries, year).classes) {
    const now = slots(snap.cells);
    const was = before.get(snap.classId) ?? new Map<string, string>();
    const keys = new Set([...now.keys(), ...was.keys()]);
    const periods = [...keys].filter((k) => now.get(k) !== was.get(k)).length;
    if (periods > 0) out.push({ classId: snap.classId, className: snap.className, periods });
  }
  return out.sort((a, b) => b.periods - a.periods || a.className.localeCompare(b.className, undefined, { numeric: true }));
}
