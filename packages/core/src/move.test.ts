// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { C, ctx, entry, S, T, TPL } from './fixtures';
import { applyMoves, moveCell } from './move';
import type { DayIndex, Entry } from './types';

const tpl = ctx.templates.find((t) => t.id === TPL.default)!;
const maths = entry('maths', 0, 1, [C.c6a], [[S.maths, T.bandara]]);

const at = (entries: Entry[], source: Entry, day: DayIndex, period: number, context = ctx, view = C.c6a as string) =>
  moveCell({
    ctx: context,
    entries,
    entry: source,
    day,
    row: period,
    display: tpl,
    inSlot: entries.filter((e) => e.day === day && e.period === period && e.classIds.includes(view)),
  });

describe('moveCell to an empty period', () => {
  it('moves when the teacher and class are free', () => {
    expect(at([maths], maths, 1, 5)).toEqual({ kind: 'move', move: { entryId: 'maths', day: 1, period: 5, from: { day: 0, period: 1 } }, subjectThatDay: false });
  });

  it('names the class the teacher is teaching', () => {
    const cell = at([maths, entry('x', 1, 5, [C.c6b], [[S.maths, T.bandara]])], maths, 1, 5);
    expect(cell).toMatchObject({ kind: 'busy', returning: false, blockers: [{ kind: 'teacher', classIds: [C.c6b], subjectId: S.maths }] });
  });

  it('blocks a combined lesson when a joined class is busy', () => {
    const joined = entry('joined', 0, 1, [C.c6a, C.c6b], [[S.maths, T.bandara]]);
    const cell = at([joined, entry('x', 1, 5, [C.c6b], [[S.english, T.rizan]])], joined, 1, 5);
    expect(cell).toMatchObject({ kind: 'busy', blockers: [{ kind: 'class', classIds: [C.c6b] }] });
    expect(at([joined], joined, 1, 5)).toMatchObject({ kind: 'move' });
  });

  it('flags the subject already on that day, but not on its own day', () => {
    const list = [maths, entry('m2', 1, 2, [C.c6a], [[S.maths, T.bandara]])];
    expect(at(list, maths, 1, 5)).toMatchObject({ kind: 'move', subjectThatDay: true });
    expect(at([maths, entry('m3', 0, 2, [C.c6a], [[S.maths, T.bandara]])], maths, 0, 5)).toMatchObject({ kind: 'move', subjectThatDay: false });
  });

  it('flags the daily limit on another day, but not within the day', () => {
    const tight = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === T.perera ? { ...t, maxPerDay: 1 } : t)) };
    const own = entry('own', 0, 1, [C.c6a], [[S.maths, T.perera]]);
    const list = [own, entry('x', 1, 2, [C.c6c], [[S.maths, T.perera]])];
    expect(at(list, own, 1, 5, tight)).toMatchObject({ kind: 'move', limit: { teacherId: T.perera, load: 1, max: 1 } });
    expect(at(list, own, 0, 5, tight)).not.toHaveProperty('limit');
  });
});

describe('moveCell onto another lesson', () => {
  const english = entry('english', 1, 5, [C.c6a], [[S.english, T.rizan]]);

  it('swaps when both teachers are free', () => {
    const cell = at([maths, english], maths, 1, 5);
    expect(cell).toEqual({ kind: 'swap', moves: [{ entryId: 'maths', day: 1, period: 5, from: { day: 0, period: 1 } }, { entryId: 'english', day: 0, period: 1, from: { day: 1, period: 5 } }] });
    if (cell.kind !== 'swap') return;
    expect(applyMoves([maths, english], cell.moves).map((e) => [e.id, e.day, e.period])).toEqual([['maths', 1, 5], ['english', 0, 1]]);
  });

  it('says which side is busy', () => {
    expect(at([maths, english, entry('x', 1, 5, [C.c6b], [[S.maths, T.bandara]])], maths, 1, 5)).toMatchObject({ kind: 'busy', returning: false, blockers: [{ teacherId: T.bandara }] });
    expect(at([maths, english, entry('x', 0, 1, [C.c6b], [[S.english, T.rizan]])], maths, 1, 5)).toMatchObject({ kind: 'busy', returning: true, blockers: [{ teacherId: T.rizan }] });
  });

  it('flags a daily limit on either side', () => {
    const tight = { ...ctx, teachers: ctx.teachers.map((t) => (t.id === T.rizan ? { ...t, maxPerDay: 1 } : t)) };
    expect(at([maths, english, entry('x', 0, 5, [C.c6b], [[S.english, T.rizan]])], maths, 1, 5, tight)).toMatchObject({ kind: 'swap', limit: { teacherId: T.rizan, load: 1, max: 1 } });
  });

  it('does not swap the same lesson, or a group or combined lesson', () => {
    expect(at([maths, entry('m2', 1, 5, [C.c6a], [[S.maths, T.bandara]])], maths, 1, 5)).toEqual({ kind: 'same' });
    const joined = entry('joined', 1, 5, [C.c6a, C.c6b], [[S.english, T.rizan]]);
    expect(at([maths, joined], maths, 1, 5)).toEqual({ kind: 'shared', classIds: [C.c6b] });
    expect(at([maths, joined], joined, 0, 1)).toEqual({ kind: 'shared', classIds: [C.c6b] });
    const group = entry('group', 1, 5, [C.c6a], [[S.music, T.fernando]], 'aesthetic');
    expect(at([maths, group], maths, 1, 5)).toEqual({ kind: 'shared', classIds: [] });
  });
});

describe('moveCell in the teacher view', () => {
  const primary = entry('primary', 0, 1, [C.c1a], [[S.english, T.rizan]]);

  it('uses the class period that overlaps the row', () => {
    expect(at([primary], primary, 1, 4, ctx, C.c1a)).toMatchObject({ kind: 'move', move: { day: 1, period: 4 } });
  });

  it('has nowhere to go after the class day ends', () => {
    expect(at([primary], primary, 1, 8, ctx, C.c1a)).toEqual({ kind: 'none', classIds: [C.c1a], returning: false });
  });

  it('only offers class periods that the view shows in the chosen row', () => {
    const row = (start: string, end: string) => ({ type: 'period' as const, start, end });
    const display = { ...tpl, rows: [row('08:00', '08:40'), row('08:40', '09:20')] };
    const long = { ...ctx, templates: ctx.templates.map((t) => (t.id === TPL.primary ? { ...t, rows: [row('08:00', '08:15'), row('08:15', '09:15')] } : t)) };
    const cell = (n: number) => moveCell({ ctx: long, entries: [primary], entry: primary, day: 1, row: n, display, inSlot: [] });
    expect(cell(1)).toMatchObject({ kind: 'move', move: { day: 1, period: 1 } });
    expect(cell(2)).toMatchObject({ kind: 'move', move: { day: 1, period: 2 } });
    const early = { ...long, templates: long.templates.map((t) => (t.id === TPL.primary ? { ...t, rows: [row('08:00', '08:50')] } : t)) };
    expect(moveCell({ ctx: early, entries: [primary], entry: primary, day: 1, row: 2, display, inSlot: [] })).toMatchObject({ kind: 'none' });
  });

  it('names the class that has no period to swap into', () => {
    const a = entry('a', 4, 8, [C.c6a], [[S.english, T.rizan]]);
    const b = entry('b', 1, 1, [C.c6c], [[S.english, T.rizan]]);
    expect(moveCell({ ctx, entries: [a, b], entry: a, day: 1, row: 1, display: tpl, inSlot: [b] })).toEqual({ kind: 'none', classIds: [C.c6c], returning: true });
  });

  it("swaps two classes' lessons only when both classes are free", () => {
    const a = entry('a', 0, 1, [C.c6a], [[S.english, T.rizan]]);
    const b = entry('b', 1, 5, [C.c6b], [[S.english, T.rizan]]);
    const cell = (extra: Entry[]) => moveCell({ ctx, entries: [a, b, ...extra], entry: a, day: 1, row: 5, display: tpl, inSlot: [b] });
    expect(cell([])).toMatchObject({ kind: 'swap' });
    expect(cell([entry('x', 0, 1, [C.c6b], [[S.maths, T.bandara]])])).toMatchObject({ kind: 'busy', returning: true, blockers: [{ kind: 'class', classIds: [C.c6b] }] });
  });
});
