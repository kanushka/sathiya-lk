// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { defaultTemplate, primaryTemplate, shortFridayTemplate } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { leavesTarget, periodTimeChanges, totalGroups } from './templateChange';

describe('periodTimeChanges', () => {
  it('groups the days that change the same way', () => {
    const [group, ...rest] = periodTimeChanges(primaryTemplate, defaultTemplate);
    expect(rest).toEqual([]);
    expect(group!.days).toEqual([0, 1, 2, 3, 4]);
    expect(group!.rows[0]).toMatchObject({ period: 1, before: { start: '07:45', end: '08:20' }, after: { start: '07:45', end: '08:30' } });
    expect(group!.rows.at(-1)).toMatchObject({ period: 8, before: null, after: { start: '12:50' } });
  });

  it('names only the day and period that differ', () => {
    expect(periodTimeChanges(defaultTemplate, shortFridayTemplate)).toMatchObject([{ days: [4], rows: [{ period: 8, after: null }] }]);
    expect(periodTimeChanges(defaultTemplate, defaultTemplate)).toEqual([]);
  });
});

describe('totalGroups', () => {
  const row = (classId: string, after: number) => ({ classId, key: 'subject:m', unit: 'minutes' as const, before: 210, after, needed: 210 });
  it('puts classes with the same totals together', () => {
    const groups = totalGroups({ classIds: ['a', 'b', 'c', 'd'], lessons: 9, outside: [], clashes: [], totals: [row('a', 170), row('b', 170), row('c', 200)] }, () => 'Maths');
    expect(groups.map((g) => g.classIds)).toEqual([['a', 'b'], ['c']]);
  });
  it('keeps classes apart when they name the item differently', () => {
    const groups = totalGroups({ classIds: ['a', 'b'], lessons: 2, outside: [], clashes: [], totals: [row('a', 170), row('b', 170)] }, (id) => id);
    expect(groups.map((g) => g.classIds)).toEqual([['a'], ['b']]);
  });
  it('flags only a target that was met', () => {
    expect(leavesTarget(row('a', 170))).toBe(true);
    expect(leavesTarget({ ...row('a', 210), before: 170 })).toBe(false);
  });
});
