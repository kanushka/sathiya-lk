// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { changeClassTeachers, classTeacherChangeIsQuiet, isClassTeacherLed, type ClassTeacherChange } from './classTeacher';
import { findConflicts } from './clash';
import { C, ctx as base, entry, G, S, T, TPL } from './fixtures';
import { classPlacement } from './progress';
import type { DayIndex, Entry, SchoolContext } from './types';

const c3a = 'c-3a';
const c3b = 'c-3b';
const c4a = 'c-4a';
const A = T.kumari;
const B = T.rSilva;
const D = T.mSilva;
const E = T.wickramasinghe;

const ctx: SchoolContext = {
  ...base,
  teachers: base.teachers.map((t) => ([A, B, D, E].includes(t.id as typeof A) ? { ...t, isPrimary: true, grades: [1, 2, 3, 4, 5], maxPerDay: 7 } : t)),
  grades: [
    ...base.grades,
    { id: 'g-3', number: 3, plan: base.grades.find((g) => g.id === G.g1)!.plan },
    { id: 'g-4', number: 4, plan: base.grades.find((g) => g.id === G.g1)!.plan },
  ],
  classes: [
    ...base.classes,
    { id: c3a, gradeId: 'g-3', name: '3A', classTeacherId: A, templateId: TPL.default },
    { id: c3b, gradeId: 'g-3', name: '3B', classTeacherId: B, templateId: TPL.default },
    { id: c4a, gradeId: 'g-4', name: '4A', classTeacherId: D, templateId: TPL.default },
  ],
};

const week = (classId: string, teacherId: string, periods = 4): Entry[] =>
  ([0, 1, 2, 3, 4] as DayIndex[]).flatMap((day) =>
    Array.from({ length: periods }, (_, i) => entry(`${classId}-${day}-${i + 1}`, day, i + 1, [classId], [[i % 2 ? S.sinhala : S.maths, teacherId]])),
  );
const english = (classId: string, teacherId: string | null): Entry => entry(`${classId}-en`, 0, 6, [classId], [[S.english, teacherId]]);

const entries: Entry[] = [...week(c3a, A), english(c3a, null), ...week(c3b, B), ...week(c4a, D), ...week(C.c1a, E)];

function apply(changes: ClassTeacherChange[], list = entries, context = ctx) {
  const res = changeClassTeachers({ ctx: context, entries: list, changes });
  const changed = new Map(res.entries.map((e) => [e.id, e]));
  const after = list.map((e) => changed.get(e.id) ?? e);
  const nextCtx: SchoolContext = {
    ...context,
    classes: context.classes.map((c) => {
      const change = changes.find((x) => x.classId === c.id);
      if (!change) return c;
      const { classTeacherId: _, ...rest } = c;
      return change.to === null ? rest : { ...rest, classTeacherId: change.to };
    }),
  };
  return { ...res, after, ctx: nextCtx };
}

const teachersOf = (list: Entry[], classId: string) => [...new Set(list.filter((e) => e.classIds.includes(classId) && e.lessons[0]!.subjectId !== S.english).map((e) => e.lessons[0]!.teacherId))];
const slots = (list: Entry[]) => list.map((e) => [e.id, e.day, e.period, e.classIds, e.lessons.map((l) => l.subjectId)]);
const placed = (list: Entry[], context: SchoolContext) => context.classes.map((c) => classPlacement(c, list, context).placed);
const clashes = (list: Entry[], context: SchoolContext) => list.flatMap((e) => findConflicts(e, list, context));
const swap: ClassTeacherChange[] = [
  { classId: c3a, from: A, to: B },
  { classId: c3b, from: B, to: A },
];

describe('changeClassTeachers', () => {
  it('leaves the lessons in place with no teacher when the class teacher is removed', () => {
    const r = apply([{ classId: c3a, from: A, to: null }]);
    expect(r.summary.classes).toEqual([{ classId: c3a, from: A, to: null, assigned: 0, unassigned: 20, busy: [], others: 0, wrongGrade: false }]);
    expect(teachersOf(r.after, c3a)).toEqual([null]);
    expect(r.entries.every((e) => e.teacherIds.length === 0)).toBe(true);
    expect(slots(r.after)).toEqual(slots(entries));
  });

  it('gives the empty lessons to a new class teacher but keeps empty specialist lessons empty', () => {
    const empty = apply([{ classId: c3a, from: A, to: null }]);
    const r = apply([{ classId: c3a, from: null, to: T.wijesekara }], empty.after, empty.ctx);
    expect(r.summary.classes[0]).toMatchObject({ assigned: 20, unassigned: 0, busy: [] });
    expect(teachersOf(r.after, c3a)).toEqual([T.wijesekara]);
    expect(r.after.find((e) => e.id === `${c3a}-en`)!.lessons[0]!.teacherId).toBeNull();
  });

  it('swaps two classes in one step with no clash, lost period or moved lesson', () => {
    const r = apply(swap);
    expect(teachersOf(r.after, c3a)).toEqual([B]);
    expect(teachersOf(r.after, c3b)).toEqual([A]);
    expect(r.summary.classes.map((c) => c.assigned)).toEqual([20, 20]);
    expect(clashes(r.after, r.ctx)).toEqual([]);
    expect(placed(r.after, r.ctx)).toEqual(placed(entries, ctx));
    expect(slots(r.after)).toEqual(slots(entries));
  });

  it('gives the same result step by step, and swapping back restores the start', () => {
    const one = apply([{ classId: c3a, from: A, to: null }]);
    const two = apply([{ classId: c3b, from: B, to: null }], one.after, one.ctx);
    const three = apply([{ classId: c3a, from: null, to: B }], two.after, two.ctx);
    const four = apply([{ classId: c3b, from: null, to: A }], three.after, three.ctx);
    const direct = apply(swap);
    expect(four.after).toEqual(direct.after);
    const back = apply([{ classId: c3a, from: B, to: A }, { classId: c3b, from: A, to: B }], direct.after, direct.ctx);
    expect(back.after).toEqual(entries);
  });

  it('rotates three classes', () => {
    const r = apply([{ classId: c3a, from: A, to: D }, { classId: c3b, from: B, to: A }, { classId: c4a, from: D, to: B }]);
    expect([c3a, c3b, c4a].map((c) => teachersOf(r.after, c))).toEqual([[D], [A], [B]]);
    expect(clashes(r.after, r.ctx)).toEqual([]);
  });

  it('swaps classes on different period templates', () => {
    const r = apply([{ classId: C.c1a, from: E, to: A }, { classId: c3a, from: A, to: E }]);
    expect(teachersOf(r.after, C.c1a)).toEqual([A]);
    expect(teachersOf(r.after, c3a)).toEqual([E]);
    expect(clashes(r.after, r.ctx)).toEqual([]);
  });

  it('leaves a lesson empty and lists it when the new teacher is busy then', () => {
    const list = [...entries, entry('sec', 1, 2, [C.c6a], [[S.english, T.wijesekara]])];
    const r = apply([{ classId: c3a, from: A, to: T.wijesekara }], list);
    expect(r.summary.classes[0]).toMatchObject({ assigned: 19, busy: [{ day: 1, period: 2, subjectId: S.sinhala }] });
    expect(r.after.find((e) => e.id === `${c3a}-1-2`)!.lessons[0]!.teacherId).toBeNull();
    expect(r.after.find((e) => e.id === 'sec')).toEqual(list.at(-1));
    expect(clashes(r.after, r.ctx)).toEqual([]);
  });

  it('never touches specialist, group, combined or other teachers\' lessons', () => {
    const fixed = [
      english(c3a, A),
      entry('grp', 0, 7, [c3a], [[S.buddhism, A], [S.islam, null]], 'religion'),
      entry('joint', 1, 7, [c3a, c4a], [[S.health, A]]),
      entry('other', 2, 7, [c3a], [[S.health, T.fonseka]]),
    ];
    const list = [...week(c3a, A), ...fixed];
    const r = apply([{ classId: c3a, from: A, to: null }], list);
    expect(r.after.slice(-4)).toEqual(fixed);
    expect(r.summary.classes[0]).toMatchObject({ unassigned: 20, others: 1 });
  });

  it('changes no lessons in grades 6 and up, even when the staffing is class-teacher led', () => {
    const list = [entry('m', 0, 1, [C.c6a], [[S.maths, T.bandara]])];
    const change = [{ classId: C.c6a, from: T.bandara, to: T.perera }];
    expect(apply(change, list).entries).toEqual([]);
    const led = { ...ctx, grades: ctx.grades.map((g) => (g.id === G.g6 ? { ...g, staffing: { mode: 'classTeacherAll' as const } } : g)) };
    const r = apply(change, list, led);
    expect(r.entries).toEqual([]);
    expect(classTeacherChangeIsQuiet(r.summary)).toBe(true);
  });

  it('changes no lessons in a primary grade taught by subject teachers', () => {
    const bySubject = { ...ctx, grades: ctx.grades.map((g) => (g.id === 'g-3' ? { ...g, staffing: { mode: 'subjectTeachers' as const } } : g)) };
    expect(apply(swap, entries, bySubject).entries).toEqual([]);
    expect(isClassTeacherLed(bySubject.classes.find((c) => c.id === c3a)!, bySubject)).toBe(false);
  });

  it('does not count lessons in their own class towards the daily limit, and warns about a grade they do not teach', () => {
    const strict = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === D ? { ...t, maxPerDay: 3, grades: [4] } : t)) };
    const r = apply([{ classId: c3a, from: A, to: D }, { classId: c4a, from: D, to: null }], [...week(c3a, A), ...week(c4a, D, 1)], strict);
    expect(r.summary.classes[0]!.wrongGrade).toBe(true);
    expect(r.summary.overLimit).toEqual([]);
    expect(r.summary.classes[0]!.assigned).toBe(20);
  });

  it('warns when lessons kept in the old class go over the daily limit', () => {
    const strict = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === D ? { ...t, maxPerDay: 2 } : t)) };
    const kept = [5, 6, 7].map((period) => entry(`${c4a}-en-${period}`, 0, period, [c4a], [[S.english, D]]));
    const r = apply([{ classId: c3a, from: A, to: D }, { classId: c4a, from: D, to: null }], [...week(c3a, A), ...kept], strict);
    expect(r.summary.overLimit).toEqual([{ teacherId: D, day: 0, load: 3, max: 2 }]);
  });

  it('is quiet for a class with no lessons', () => {
    expect(classTeacherChangeIsQuiet(apply([{ classId: c3a, from: A, to: null }], []).summary)).toBe(true);
    expect(classTeacherChangeIsQuiet(apply([{ classId: c3a, from: A, to: null }]).summary)).toBe(false);
  });
});
