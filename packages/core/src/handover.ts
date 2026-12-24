// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { teacherDayLoad } from './availability';
import { findConflicts, withTeacherIds } from './clash';
import { DAYS, findClass, gradeOf } from './lookup';
import type { DayIndex, Entry, SchoolClass, SchoolContext } from './types';

export interface HandoverSlot { day: DayIndex; period: number; classIds: string[]; subjectId: string }
export interface HandoverSummary {
  /** Lessons the leaving teacher has. */
  lessons: number;
  /** Lessons the chosen teacher gets. */
  moved: number;
  /** Lessons left with no teacher because the chosen teacher is busy then. */
  busy: HandoverSlot[];
  overLimit: { day: DayIndex; load: number; max: number }[];
  /** Subjects and grades of the moved lessons that the chosen teacher does not teach. */
  subjectIds: string[];
  grades: number[];
}
export interface ClassHandover { classId: string; teacherId: string | null }

/** A teacher can own only one class, so the chosen teacher gets one only when they have none. */
export function handOverClasses(classes: readonly SchoolClass[], from: string, to: string | null): ClassHandover[] {
  let free = to !== null && !classes.some((c) => c.classTeacherId === to);
  return classes
    .filter((c) => c.classTeacherId === from)
    .map((c) => {
      const teacherId = free ? to : null;
      free = false;
      return { classId: c.id, teacherId };
    });
}

export function handOverLessons(args: { ctx: SchoolContext; entries: Entry[]; from: string; to: string | null }): { entries: Entry[]; summary: HandoverSummary } {
  const { ctx, entries, from, to } = args;
  const setTeacher = (e: Entry, teacherId: string | null): Entry => ({
    ...withTeacherIds({ ...e, lessons: e.lessons.map((l) => (l.teacherId === from ? { ...l, teacherId } : l)) }),
    id: e.id,
  });

  const after = new Map(entries.map((e) => [e.id, e]));
  const own = entries.filter((e) => e.lessons.some((l) => l.teacherId === from)).sort((a, b) => a.day - b.day || a.period - b.period);
  for (const e of own) after.set(e.id, setTeacher(e, null));

  const teacher = ctx.teachers.find((t) => t.id === to);
  const busy: HandoverSlot[] = [];
  const subjectIds = new Set<string>();
  const grades = new Set<number>();
  let moved = 0;
  if (to !== null) {
    for (const e of own) {
      const lessons = e.lessons.filter((l) => l.teacherId === from);
      const next = setTeacher(e, to);
      const inGroup = e.lessons.some((l) => l.teacherId === to);
      if (inGroup || findConflicts(next, [...after.values()], ctx).some((c) => c.kind === 'teacher' && c.id === to)) {
        busy.push({ day: e.day, period: e.period, classIds: e.classIds, subjectId: lessons[0]!.subjectId });
        continue;
      }
      after.set(e.id, next);
      moved += 1;
      if (!teacher) continue;
      if (!teacher.isPrimary) for (const l of lessons) if (!teacher.subjectIds.includes(l.subjectId)) subjectIds.add(l.subjectId);
      for (const id of e.classIds) {
        const cls = findClass(ctx, id);
        const grade = cls && gradeOf(ctx, cls)?.number;
        if (grade !== undefined && !teacher.grades.includes(grade)) grades.add(grade);
      }
    }
  }

  const result = entries.map((e) => after.get(e.id)!);
  const overLimit: HandoverSummary['overLimit'] = [];
  if (teacher) {
    const got = new Set(handOverClasses(ctx.classes, from, to).flatMap((c) => (c.teacherId === null ? [] : [c.classId])));
    const ctxAfter = { ...ctx, classes: ctx.classes.map((c) => (got.has(c.id) ? { ...c, classTeacherId: teacher.id } : c)) };
    for (const day of DAYS) {
      const load = teacherDayLoad(teacher.id, day, result, ctxAfter);
      if (load > teacher.maxPerDay && load > teacherDayLoad(teacher.id, day, entries, ctx)) overLimit.push({ day, load, max: teacher.maxPerDay });
    }
  }
  return {
    entries: result.filter((e, i) => e !== entries[i]),
    summary: { lessons: own.length, moved, busy, overLimit, subjectIds: [...subjectIds], grades: [...grades].sort((a, b) => a - b) },
  };
}
