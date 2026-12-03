// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { C, ctx, entries, entry, S } from './fixtures';
import { subjectClasses } from './subjectClasses';
import { classPlacement } from './progress';

describe('subjectClasses', () => {
  it('lists classes from grade plans, a class plan override and group options, sorted by grade', () => {
    expect(subjectClasses(S.buddhism, ctx, entries).map((u) => [u.className, u.source, u.group?.key ?? null])).toEqual([
      ['1A', 'grade', 'religion'],
      ['6A', 'grade', 'religion'],
      ['6B', 'grade', 'religion'],
      ['6C', 'grade', 'religion'],
      ['12A', 'class', null],
    ]);
  });

  it('skips a class whose own plan drops the subject', () => {
    expect(subjectClasses(S.science, ctx, entries).map((u) => u.className)).toEqual(['6A', '6B', '6C']);
  });

  it('reports placed against needed from the class progress', () => {
    const six = subjectClasses(S.maths, ctx, entries).find((u) => u.classId === C.c6b)!;
    const cls = ctx.classes.find((c) => c.id === C.c6b)!;
    const row = classPlacement(cls, entries, ctx).rows.find((r) => r.item.kind === 'subject' && r.item.subjectId === S.maths)!;
    expect(six).toMatchObject({ needed: 6, placed: Math.min(row.placed, 6), unit: 'periods' });
  });

  it('adds a class that only has the subject on its timetable', () => {
    const stray = entry('e-stray', 0, 1, [C.c12a], [[S.science, null]]);
    expect(subjectClasses(S.science, ctx, [...entries, stray]).find((u) => u.classId === C.c12a)).toMatchObject({ source: 'timetable', placed: 1, needed: 0 });
  });

  it('is empty for a subject no class uses', () => {
    expect(subjectClasses('s-none', ctx, entries)).toEqual([]);
  });
});
