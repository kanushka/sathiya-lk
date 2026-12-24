// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { teacherDayLoad } from './availability';
import { findConflicts, withTeacherIds } from './clash';
import { DAYS, findClass, gradeOf } from './lookup';
import { PRIMARY_GRADE_MAX, staffingFor } from './staffing';
import type { DayIndex, Entry, SchoolClass, SchoolContext } from './types';

export interface ClassTeacherChange { classId: string; from: string | null; to: string | null }
export interface ClassTeacherSlot { day: DayIndex; period: number; subjectId: string }
export interface ClassTeacherResult {
  classId: string;
  from: string | null;
  to: string | null;
  /** Lessons the new class teacher gets. */
  assigned: number;
  /** Lessons that lose their teacher because the class is left without one. */
  unassigned: number;
  /** Lessons left with no teacher because the new class teacher is busy then. */
  busy: ClassTeacherSlot[];
  /** Class-teacher lessons that stay with someone else. */
  others: number;
  wrongGrade: boolean;
}
export interface ClassTeacherOverLimit { teacherId: string; day: DayIndex; load: number; max: number }
export interface ClassTeacherSummary { classes: ClassTeacherResult[]; overLimit: ClassTeacherOverLimit[] }

/** Lessons of the class belong to its class teacher, so they move when the class teacher changes. */
export function isClassTeacherLed(cls: SchoolClass, ctx: SchoolContext): boolean {
  const grade = gradeOf(ctx, cls);
  return grade !== undefined && grade.number <= PRIMARY_GRADE_MAX && staffingFor(grade, ctx).mode !== 'subjectTeachers';
}

function followsClassTeacher(e: Entry, cls: SchoolClass, ctx: SchoolContext): boolean {
  const grade = gradeOf(ctx, cls);
  const lesson = e.lessons[0];
  if (!grade || !lesson || !isClassTeacherLed(cls, ctx)) return false;
  if (e.groupKey !== undefined || e.lessons.length !== 1 || e.classIds.length !== 1 || e.classIds[0] !== cls.id) return false;
  const staffing = staffingFor(grade, ctx);
  return staffing.mode === 'classTeacherAll' || !staffing.specialistSubjectIds.includes(lesson.subjectId);
}

function withClassTeacher(cls: SchoolClass, teacherId: string | null): SchoolClass {
  const { classTeacherId: _, ...rest } = cls;
  return teacherId === null ? rest : { ...rest, classTeacherId: teacherId };
}

export function changeClassTeachers(args: { ctx: SchoolContext; entries: Entry[]; changes: ClassTeacherChange[] }): { entries: Entry[]; summary: ClassTeacherSummary } {
  const { changes } = args;
  const changeOf = new Map(changes.map((c) => [c.classId, c]));
  const ctx: SchoolContext = {
    ...args.ctx,
    classes: args.ctx.classes.map((c) => {
      const change = changeOf.get(c.id);
      return change ? withClassTeacher(c, change.to) : c;
    }),
  };
  const setTeacher = (e: Entry, teacherId: string | null): Entry => ({ ...withTeacherIds({ ...e, lessons: [{ ...e.lessons[0]!, teacherId }] }), id: e.id });

  // Every outgoing teacher is freed before anyone is assigned, so the two sides of a swap never block each other.
  const after = new Map(args.entries.map((e) => [e.id, e]));
  const following = new Map<string, string[]>();
  const freed = new Map<string, number>();
  for (const { classId, from } of changes) {
    const cls = findClass(ctx, classId);
    const own = cls ? args.entries.filter((e) => followsClassTeacher(e, cls, ctx)) : [];
    const outgoing = from === null ? [] : own.filter((e) => e.lessons[0]!.teacherId === from);
    for (const e of outgoing) after.set(e.id, setTeacher(e, null));
    following.set(classId, own.map((e) => e.id));
    freed.set(classId, outgoing.length);
  }

  const classes = changes.map(({ classId, from, to }): ClassTeacherResult => {
    const cls = findClass(ctx, classId);
    const grade = cls && gradeOf(ctx, cls);
    const teacher = ctx.teachers.find((t) => t.id === to);
    const ids = following.get(classId) ?? [];
    const busy: ClassTeacherSlot[] = [];
    let assigned = 0;
    if (to !== null) {
      for (const id of ids) {
        const e = after.get(id)!;
        if (e.lessons[0]!.teacherId !== null) continue;
        const next = setTeacher(e, to);
        if (findConflicts(next, [...after.values()], ctx).some((c) => c.kind === 'teacher')) {
          busy.push({ day: e.day, period: e.period, subjectId: e.lessons[0]!.subjectId });
          continue;
        }
        after.set(id, next);
        assigned += 1;
      }
    }
    busy.sort((a, b) => a.day - b.day || a.period - b.period);
    const others = ids.filter((id) => ![null, to].includes(after.get(id)!.lessons[0]!.teacherId)).length;
    return {
      classId,
      from,
      to,
      assigned,
      unassigned: to === null ? freed.get(classId)! : 0,
      busy,
      others,
      wrongGrade: !!cls && !!grade && !!teacher && isClassTeacherLed(cls, ctx) && !teacher.grades.includes(grade.number),
    };
  });

  const result = args.entries.map((e) => after.get(e.id)!);
  const overLimit: ClassTeacherOverLimit[] = [];
  for (const id of new Set(changes.flatMap((c) => (c.to === null ? [] : [c.to])))) {
    const teacher = ctx.teachers.find((t) => t.id === id);
    if (!teacher) continue;
    for (const day of DAYS) {
      const load = teacherDayLoad(id, day, result, ctx);
      if (load > teacher.maxPerDay && load > teacherDayLoad(id, day, args.entries, args.ctx)) overLimit.push({ teacherId: id, day, load, max: teacher.maxPerDay });
    }
  }
  return { entries: result.filter((e, i) => e !== args.entries[i]), summary: { classes, overLimit } };
}

export const classTeacherChangeIsQuiet = (s: ClassTeacherSummary): boolean =>
  s.overLimit.length === 0 && s.classes.every((c) => c.assigned + c.unassigned + c.busy.length === 0 && !c.wrongGrade);
