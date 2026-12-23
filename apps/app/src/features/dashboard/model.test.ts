// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { classPlacement, formatSummary, teacherDayLoad, type SchoolContext } from '@sathiya/core';
import { C, ctx, entries, entry, mahasen, S, shortFridayTemplate, T, TPL } from '@sathiya/core/fixtures';
import { describe, expect, it } from 'vitest';
import { attentionItems, classChips, dashboardStats, publishProblems } from './model';

const rows = shortFridayTemplate.rows;
const shrunk: SchoolContext = {
  ...ctx,
  templates: ctx.templates.map((t) => (t.id === TPL.shortFriday ? { ...shortFridayTemplate, days: { 0: rows, 1: rows, 2: rows, 3: rows, 4: rows.slice(0, -3) } } : t)),
};
const chipOf = (c: SchoolContext, list: typeof entries, name: string) => classChips(c, list).flatMap((g) => g.classes).find((x) => x.name === name)!;

describe('dashboard model', () => {
  it('computes stats from fixtures', () => {
    expect(dashboardStats(ctx, entries)).toEqual({ classCount: 5, classesComplete: 0, emptySlots: 145, clashes: 0, overLimit: 0 });
  });

  it('counts a teacher double-booked across classes as one clash', () => {
    const clash = [...entries, entry('x1', 0, 1, [C.c6c], [[S.maths, T.perera]])];
    expect(dashboardStats(ctx, clash).clashes).toBe(1);
  });

  it('flags over-limit teachers in stats', () => {
    const over = Array.from({ length: 8 }, (_, i) => entry(`o${i}`, 0, i + 1, [C.c6a], [[S.health, T.kumara]]));
    expect(dashboardStats(ctx, [...entries, ...over]).overLimit).toBe(1);
  });

  it('groups class chips by grade with status', () => {
    const groups = classChips(ctx, entries);
    expect(groups.map((g) => g.number)).toEqual([1, 6, 12]);
    const six = groups.find((g) => g.number === 6)!;
    expect(six.classes.map((c) => [c.name, c.status])).toEqual([
      ['6A', 'partial'],
      ['6B', 'partial'],
      ['6C', 'partial'],
    ]);
    expect(groups.find((g) => g.number === 12)!.classes[0]).toMatchObject({ name: '12A', placed: 0, needed: 40, status: 'empty' });
  });

  it('marks a class complete when every plan item is placed', () => {
    const plan = ctx.classes.find((c) => c.id === C.c12a)!.planOverride!;
    let slot = 0;
    const full = plan.flatMap((item) =>
      Array.from({ length: item.perWeek }, () => {
        const n = slot++;
        return entry(`f${n}`, (n % 5) as 0, 1 + Math.floor(n / 5), [C.c12a], [[item.kind === 'subject' ? item.subjectId : '', null]]);
      }),
    );
    const chip = classChips(ctx, [...entries, ...full]).find((g) => g.number === 12)!.classes[0]!;
    expect(chip).toMatchObject({ placed: 40, needed: 40, status: 'complete' });
    expect(dashboardStats(ctx, [...entries, ...full]).classesComplete).toBe(1);
  });

  it('builds attention items with links and no raw detail', () => {
    const over = Array.from({ length: 8 }, (_, i) => entry(`o${i}`, 0, i + 1, [C.c6a], [[S.sinhala, T.kumara]]));
    const items = attentionItems(ctx, [...entries, ...over], 'en');
    const limit = items.find((i) => i.kind === 'over-limit' && i.params.teacher === 'Mr. S. Kumara')!;
    expect(limit.to).toBe('/timetable/teacher?t=t-kumara');
    expect(limit).toMatchObject({ days: [{ day: 0, n: 8 }], params: { max: 7 } });
    const target = items.find((i) => i.kind === 'over-target')!;
    expect(target.to).toMatch(/^\/timetable\/class\?c=c-6a/);
    expect(JSON.stringify(items)).not.toMatch(/periods on|outside the class/);
    const si = attentionItems(ctx, [...entries, ...over], 'si').find((i) => i.kind === 'over-limit')!;
    expect(si.params.teacher).toBe('Mr. S. Kumara');
  });

  it('puts orphaned entries first, then one row per teacher by days over the limit', () => {
    const day = (prefix: string, d: 0 | 1 | 2, teacher: string, cls: string, count = 8) =>
      Array.from({ length: count }, (_, i) => entry(`${prefix}${d}${i}`, d, i + 1, [cls], [[S.health, teacher]]));
    const over = [...day('k', 0, T.kumara, C.c6a), ...day('b', 0, T.bandara, C.c12a), ...day('b', 2, T.bandara, C.c12a, 9)];
    const items = attentionItems(shrunk, [...entries, ...over], 'en');
    expect(items[0]!.kind).toBe('orphaned');
    const limits = items.filter((i) => i.kind === 'over-limit');
    expect(limits.map((i) => i.key)).toEqual([`over-limit:${T.bandara}`, `over-limit:${T.kumara}`]);
    expect(limits[0]!.days).toEqual(([0, 2] as const).map((d) => ({ day: d, n: teacherDayLoad(T.bandara, d, [...entries, ...over], shrunk) })));
    const kinds = items.map((i) => i.kind);
    expect(kinds.lastIndexOf('over-limit')).toBeLessThan(kinds.indexOf('over-target'));
  });

  it('class chips match the class page placement, capping over-plan and leaving out orphans', () => {
    const over = [...entries, entry('x1', 2, 4, [C.c6b], [[S.maths, T.perera]]), entry('x2', 4, 5, [C.c6b], [[S.maths, T.perera]])];
    const sixB = ctx.classes.find((c) => c.id === C.c6b)!;
    const { placed, needed } = classPlacement(sixB, over, ctx);
    expect(chipOf(ctx, over, '6B')).toMatchObject({ placed, needed });
    expect(chipOf(ctx, over, '6B').placed).toBe(36);
    expect(chipOf(ctx, entries, '6C')).toMatchObject({ placed: 1, status: 'partial' });
    expect(chipOf(shrunk, entries, '6C')).toMatchObject({ placed: 0, status: 'empty' });
  });

  it('links an orphaned entry to its class view at the outside-template list', () => {
    const items = attentionItems(shrunk, entries, 'en');
    const orphan = items.find((i) => i.kind === 'orphaned')!;
    expect(orphan.to).toBe('/timetable/class/c-6c#outside-template');
    expect(orphan.params).toMatchObject({ class: '6C', period: 7, day: 4 });
  });

  it('raises a joined entry outside one class’s template on that class', () => {
    const joint = entry('j', 4, 8, [C.c6b, C.c6c], [[S.maths, T.perera]]);
    const orphans = attentionItems(ctx, [...entries, joint], 'en').filter((i) => i.kind === 'orphaned');
    expect(orphans).toHaveLength(1);
    expect(orphans[0]!.to).toBe('/timetable/class/c-6c#outside-template');
    expect(publishProblems(ctx, [...entries, joint]).orphaned).toBe(1);
  });

  it('does not count orphaned entries as filled slots', () => {
    expect(dashboardStats(shrunk, entries).emptySlots).toBe(dashboardStats(shrunk, entries.filter((e) => e.id !== 'e-6c-4-7')).emptySlots);
  });

  it('counts an entry whose class was deleted as orphaned in the publish summary', () => {
    const stray = entry('stray', 0, 1, ['c-gone'], [[S.maths, T.perera]]);
    expect(publishProblems(ctx, [...entries, stray]).orphaned).toBe(1);
  });

  it('counts open problems by kind for the publish summary', () => {
    expect(publishProblems(ctx, entries)).toEqual({ incomplete: 5, clashes: 0, overLimit: 0, overTarget: 0, orphaned: 0, groupNoTeacher: 0, total: 5 });
    const over = Array.from({ length: 8 }, (_, i) => entry(`o${i}`, 0, i + 1, [C.c6a], [[S.sinhala, T.kumara]]));
    expect(publishProblems(shrunk, [...entries, ...over])).toEqual({ incomplete: 5, clashes: 2, overLimit: 1, overTarget: 1, orphaned: 1, groupNoTeacher: 0, total: 10 });
  });

  it('summarises an all-minutes class in minutes and a mixed class by met rows', () => {
    const cls = mahasen.ctx.classes[0]!;
    const es = [entry('m1', 0, 1, [cls.id], [[mahasen.S.maths, 'mh-t-1a']])];
    const chip = chipOf(mahasen.ctx, es, '1A');
    expect(formatSummary(chip.summary, 'en')).toBe('1h 50m/17h 30m');
    const mixedGrade = { ...mahasen.ctx.grades[0]!, plan: [{ kind: 'subject' as const, subjectId: mahasen.S.maths, perWeek: 60, unit: 'minutes' as const }, { kind: 'subject' as const, subjectId: mahasen.S.english, perWeek: 2 }] };
    const mixed = { ...mahasen.ctx, grades: [mixedGrade] };
    expect(formatSummary(chipOf(mixed, es, '1A').summary, 'en')).toBe('1/2');
  });

  it('reports over-target amounts in minutes for time rows', () => {
    const cls = mahasen.ctx.classes[0]!;
    const es = [entry('m1', 0, 1, [cls.id], [[mahasen.S.coCurricular, 'mh-t-1a']])];
    const item = attentionItems(mahasen.ctx, es, 'en').find((i) => i.kind === 'over-target')!;
    expect(item.params).toMatchObject({ placed: '1h', needed: '30 min', extra: '30 min', context: 'minutes' });
  });
});
