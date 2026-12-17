// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { buildSnapshots, type ReliefDay, type SchoolContext, type Year } from '@sathiya/core';
import { C, ctx, entries, entry, S, T } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { reliefLeaders, reliefToday, subjectsLeft, teacherLoads, unpublishedChanges } from './phases';

const year: Year = { id: 'y', label: '2027', status: 'published', publishedAt: 1 };

describe('subjectsLeft', () => {
  it('sums each subject across classes and sorts the least placed first', () => {
    const { left } = subjectsLeft(ctx, entries);
    const maths = left.find((s) => s.name.nameEn === 'Mathematics' && s.unit === 'periods')!;
    const byClass = ctx.classes.length;
    expect(maths.needed).toBeGreaterThan(maths.placed);
    expect(maths.classesLeft).toBeLessThanOrEqual(byClass);
    const ratios = left.map((s) => s.placed / s.needed);
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b));
  });

  it('moves a subject to done once every class has it placed', () => {
    const only: SchoolContext = { ...ctx, classes: ctx.classes.filter((c) => c.id === C.c12a) };
    const eng = Array.from({ length: 4 }, (_, i) => entry(`en${i}`, 0, i + 1, [C.c12a], [[S.english, T.perera]]));
    const { left, done } = subjectsLeft(only, eng);
    expect(done.map((s) => s.name.nameEn)).toContain('English');
    expect(left.map((s) => s.name.nameEn)).not.toContain('English');
  });
});

describe('teacherLoads', () => {
  it('flags over the limit, no periods and below the weekly minimum', () => {
    const idle = { ...ctx.teachers[0]!, id: 't-idle', name: 'Idle' };
    const withMin: SchoolContext = { ...ctx, teachers: [...ctx.teachers.map((t) => (t.id === T.gunasekara ? { ...t, minPerWeek: 10 } : t)), idle] };
    const over = Array.from({ length: 8 }, (_, i) => entry(`o${i}`, 0, i + 1, [C.c6a], [[S.health, T.kumara]]));
    const rows = teacherLoads(withMin, [...entries, ...over]);
    const by = (id: string) => rows.find((r) => r.teacher.id === id)!;
    expect(by(T.kumara).status).toBe('over');
    expect(by(T.gunasekara)).toMatchObject({ periods: 4, status: 'under' });
    expect(by('t-idle')).toMatchObject({ periods: 0, status: 'none' });
    expect(by(T.kumara).max).toBe(by(T.kumara).teacher.maxPerDay * 5);
    expect(rows.map((r) => r.periods)).toEqual([...rows.map((r) => r.periods)].sort((a, b) => b - a));
  });
});

describe('reliefToday', () => {
  const day: ReliefDay = {
    date: '2026-12-18',
    day: 4,
    leaves: [{ teacherId: T.perera, type: 'full', entryIds: [] }],
    reliefs: [
      { entryId: 'a', absentTeacherId: T.perera, day: 4, period: 3, start: '09:00', end: '09:40', classIds: [C.c6b], subjectId: S.maths, reliefTeacherId: T.bandara },
      { entryId: 'b', absentTeacherId: T.perera, day: 4, period: 1, start: '07:40', end: '08:20', classIds: [C.c6a, C.c6b], subjectId: S.maths, reliefTeacherId: null },
    ],
    names: { [T.perera]: { en: 'Mrs. Perera', si: 'පෙරේරා මිය' }, [T.bandara]: { en: 'Mr. Bandara' } },
    updatedAt: 0,
    updatedBy: 'u',
  };

  it('lists absent teachers with periods in order and counts open ones', () => {
    const r = reliefToday(ctx, day, 'en');
    expect(r).toMatchObject({ covered: 1, open: 1 });
    expect(r.absent[0]).toEqual({
      teacherId: T.perera,
      name: 'Mrs. Perera',
      type: 'full',
      slots: [
        { period: 1, classes: '6A+6B', coveredBy: null },
        { period: 3, classes: '6B', coveredBy: 'Mr. Bandara' },
      ],
    });
    expect(reliefToday(ctx, day, 'si').absent[0]!.name).toBe('පෙරේරා මිය');
  });

  it('is empty without a relief day', () => {
    expect(reliefToday(ctx, null, 'en')).toEqual({ absent: [], covered: 0, open: 0 });
  });
});

describe('reliefLeaders', () => {
  it('ranks teachers by covers and averages over all teachers', () => {
    const { rows, average } = reliefLeaders(ctx, { counts: { [T.bandara]: 12, [T.perera]: 20, [T.kumara]: 0 } }, 1);
    expect(rows.map((r) => [r.teacher.id, r.count])).toEqual([[T.perera, 20]]);
    expect(average).toBe(Math.round((32 / ctx.teachers.length) * 10) / 10);
  });
});

describe('unpublishedChanges', () => {
  const published = buildSnapshots(ctx, entries, year).classes;

  it('is empty when the draft matches what was published', () => {
    expect(unpublishedChanges(ctx, entries, year, published)).toEqual([]);
  });

  it('counts changed periods per class', () => {
    const moved = entries.filter((e) => e.id !== 'e-6a-2-4').concat(entry('e-6a-2-4', 3, 4, [C.c6a], [[S.maths, T.perera]]));
    const added = [...moved, entry('n1', 1, 1, [C.c12a], [[S.english, T.perera]])];
    expect(unpublishedChanges(ctx, added, year, published)).toEqual([
      { classId: C.c6a, className: '6A', periods: 2 },
      { classId: C.c12a, className: '12A', periods: 1 },
    ]);
  });

  it('treats a teacher change as a changed period', () => {
    const swapped = entries.map((e) => (e.id === 'e-6a-0-1' ? { ...e, lessons: [{ subjectId: S.maths, teacherId: T.perera }] } : e));
    expect(unpublishedChanges(ctx, swapped, year, published)).toEqual([{ classId: C.c6a, className: '6A', periods: 1 }]);
  });
});
