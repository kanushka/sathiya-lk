// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { findConflicts } from './clash';
import { C, ctx as base, entry, S, T } from './fixtures';
import { handOverClasses, handOverLessons } from './handover';
import type { Entry, SchoolContext } from './types';

const from = T.perera; // class teacher of 6B
const to = T.kumara; // Health, grades 6 to 11, no class
const ctx: SchoolContext = {
  ...base,
  teachers: base.teachers.map((t) => (t.id === to ? { ...t, subjectIds: [S.maths, S.science] } : t)),
};
const run = (entries: Entry[], target: string | null = to, context = ctx) => {
  const r = handOverLessons({ ctx: context, entries, from, to: target });
  const changed = new Map(r.entries.map((e) => [e.id, e]));
  return { ...r, all: entries.map((e) => changed.get(e.id) ?? e) };
};

describe('handOverLessons', () => {
  it('moves every lesson to the chosen teacher and leaves other lessons alone', () => {
    const other = entry('x', 2, 1, [C.c6a], [[S.english, T.rizan]]);
    const { entries, summary } = run([entry('a', 0, 1, [C.c6b], [[S.maths, from]]), entry('b', 1, 2, [C.c6a], [[S.science, from]]), other]);
    expect(entries.map((e) => [e.id, e.lessons[0]!.teacherId, e.teacherIds])).toEqual([['a', to, [to]], ['b', to, [to]]]);
    expect(summary).toEqual({ lessons: 2, moved: 2, busy: [], overLimit: [], subjectIds: [], grades: [] });
  });

  it('empties every lesson when nobody is chosen', () => {
    const { entries, summary } = run([entry('a', 0, 1, [C.c6b], [[S.maths, from]])], null);
    expect(entries[0]).toMatchObject({ lessons: [{ subjectId: S.maths, teacherId: null }], teacherIds: [] });
    expect(summary).toMatchObject({ lessons: 1, moved: 0, busy: [] });
  });

  it('empties a lesson when the chosen teacher is busy then, and never double-books', () => {
    const { all, summary } = run([
      entry('late', 3, 5, [C.c6b], [[S.science, from]]),
      entry('early', 0, 3, [C.c6b], [[S.maths, from]]),
      entry('own1', 0, 3, [C.c6a], [[S.health, to]]),
      entry('own2', 3, 5, [C.c6a], [[S.health, to]]),
      entry('free', 1, 1, [C.c6b], [[S.maths, from]]),
    ]);
    expect(summary).toMatchObject({
      lessons: 3,
      moved: 1,
      busy: [
        { day: 0, period: 3, classIds: [C.c6b], subjectId: S.maths },
        { day: 3, period: 5, classIds: [C.c6b], subjectId: S.science },
      ],
    });
    expect(all.find((e) => e.id === 'early')!.lessons[0]!.teacherId).toBeNull();
    for (const e of all) expect(findConflicts(e, all, ctx).filter((c) => c.kind === 'teacher')).toEqual([]);
  });

  it('empties the option of a parallel group where the chosen teacher takes another option', () => {
    const group = entry('g', 0, 2, [C.c6a, C.c6b], [[S.buddhism, from], [S.islam, to]], 'religion');
    const { entries, summary } = run([group]);
    expect(entries[0]!.lessons).toEqual([{ subjectId: S.buddhism, teacherId: null }, { subjectId: S.islam, teacherId: to }]);
    expect(entries[0]!.teacherIds).toEqual([to]);
    expect(summary.busy).toEqual([{ day: 0, period: 2, classIds: [C.c6a, C.c6b], subjectId: S.buddhism }]);
  });

  it('moves a combined lesson once and keeps the other options of its group', () => {
    const group = entry('g', 0, 2, [C.c6a, C.c6b], [[S.maths, from], [S.islam, T.rizan]], 'religion');
    const { entries, summary } = run([group]);
    expect(entries[0]!.teacherIds).toEqual([to, T.rizan]);
    expect(summary).toMatchObject({ lessons: 1, moved: 1 });
  });

  it('reports the days that go over the daily limit because of the move', () => {
    const tight = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === to ? { ...t, maxPerDay: 1 } : t)) };
    const { summary } = run([entry('own', 1, 1, [C.c6a], [[S.maths, to]]), entry('a', 1, 2, [C.c6b], [[S.maths, from]]), entry('b', 2, 1, [C.c6b], [[S.maths, from]])], to, tight);
    expect(summary.overLimit).toEqual([{ day: 1, load: 2, max: 1 }]);
  });

  it('reports subjects and grades the chosen teacher does not teach, for moved lessons only', () => {
    const { summary } = run([
      entry('a', 0, 1, [C.c12a], [[S.maths, from]]),
      entry('b', 1, 1, [C.c6b], [[S.history, from]]),
      entry('c', 2, 1, [C.c6b], [[S.art, from]]),
      entry('own', 2, 1, [C.c6a], [[S.health, to]]),
    ]);
    expect(summary).toMatchObject({ subjectIds: [S.history], grades: [12] });
  });

  it('accepts any subject for a primary teacher', () => {
    const { summary } = run([entry('a', 0, 1, [C.c1a], [[S.history, from]])], T.wickramasinghe);
    expect(summary).toMatchObject({ subjectIds: [], grades: [] });
  });
});

describe('handOverClasses', () => {
  it('gives the class to the chosen teacher', () => {
    expect(handOverClasses(ctx.classes, from, to)).toEqual([{ classId: C.c6b, teacherId: to }]);
  });
  it('leaves the class without a teacher when the chosen one already has a class or nobody is chosen', () => {
    expect(handOverClasses(ctx.classes, from, T.bandara)).toEqual([{ classId: C.c6b, teacherId: null }]);
    expect(handOverClasses(ctx.classes, from, null)).toEqual([{ classId: C.c6b, teacherId: null }]);
  });
  it('gives only one of several classes', () => {
    const classes = [...ctx.classes, { ...ctx.classes[0]!, id: 'c-9', classTeacherId: from }];
    expect(handOverClasses(classes, from, to).map((c) => c.teacherId)).toEqual([to, null]);
  });
});

it('does not count a new class teacher\'s own class towards the daily limit', () => {
  const primary: SchoolContext = {
    ...ctx,
    teachers: ctx.teachers.map((t) => (t.id === to ? { ...t, isPrimary: true, grades: [1], maxPerDay: 1 } : t)),
    classes: ctx.classes.map((c) => (c.id === C.c1a ? { ...c, classTeacherId: from } : { ...c, classTeacherId: undefined })),
  };
  const { summary } = run([entry('a', 0, 1, [C.c1a], [[S.maths, from]]), entry('b', 0, 2, [C.c1a], [[S.sinhala, from]])], to, primary);
  expect(summary).toMatchObject({ moved: 2, overLimit: [] });
});
