// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { C, ctx, defaultTemplate, entries, entries6B, entry, S, T, TPL } from './fixtures';
import { orphanedEntries, setupUses, totalUses, usageCount, warnings } from './usage';
import type { SchoolContext } from './types';

describe('usageCount', () => {
  it('counts entries using a subject', () => {
    const expected = entries.filter((e) => e.lessons.some((l) => l.subjectId === S.science)).length;
    expect(usageCount('subject', S.science, ctx, entries)).toBe(expected);
    expect(expected).toBe(4);
  });

  it('counts teachers, classes and templates', () => {
    expect(usageCount('teacher', T.perera, ctx, entries)).toBe(7);
    expect(usageCount('teacher', T.jayawardena, ctx, entries)).toBe(0);
    expect(usageCount('class', C.c6a, ctx, entries)).toBe(5);
    expect(usageCount('template', TPL.default, ctx, entries)).toBe(3);
    expect(usageCount('template', TPL.primary, ctx, entries)).toBe(1);
  });
});

const shrunk: SchoolContext = {
  ...ctx,
  templates: ctx.templates.map((t) => (t.id === TPL.default ? { ...defaultTemplate, rows: defaultTemplate.rows.slice(0, -1) } : t)),
};

describe('orphanedEntries', () => {
  it('returns nothing for the fixtures', () => {
    expect(orphanedEntries(entries, ctx)).toEqual([]);
  });

  it('returns period-8 entries after the template shrinks to 7', () => {
    const orphans = orphanedEntries(entries, shrunk);
    expect(orphans.map((e) => e.id)).toEqual(entries.filter((e) => e.period === 8 && e.classIds[0] !== C.c6c).map((e) => e.id));
    expect(orphans).toHaveLength(5);
  });
});

describe('warnings', () => {
  it('is empty for the fixtures', () => {
    expect(warnings(entries, ctx)).toEqual([]);
  });

  it('reports over-limit for an 8-period day and over-target', () => {
    const day = [1, 2, 3, 4, 5, 6, 7, 8].map((p) => entry(`m-${p}`, 0, p, [C.c6b], [[S.maths, T.perera]]));
    expect(warnings(day, ctx)).toEqual([
      { kind: 'over-limit', refId: T.perera, day: 0, detail: '8 periods on Mon, limit 7' },
      { kind: 'over-target', refId: C.c6b, detail: 'Mathematics 8/6', planKey: `subject:${S.maths}` },
    ]);
  });

  it('does not count orphaned entries toward over-target', () => {
    const orphan = entry('o', 2, 8, [C.c6b], [[S.maths, T.perera]]);
    expect(warnings([...entries6B, orphan], shrunk).filter((w) => w.kind === 'over-target')).toEqual([]);
  });

  it('reports group entries missing a teacher and orphans', () => {
    const group = entry('g', 1, 4, [C.c6a, C.c6b], [[S.buddhism, T.ananda], [S.islam, null]], 'religion');
    const orphan = entry('o', 2, 8, [C.c6b], [[S.history, T.rSilva]]);
    expect(warnings([group, orphan], shrunk)).toEqual([
      { kind: 'group-no-teacher', refId: 'g', day: 1, detail: 'Religion has an option without a teacher' },
      { kind: 'orphaned', refId: 'o', classId: C.c6b, day: 2, detail: 'Wed P8 is outside the class template' },
    ]);
  });

  it('judges a joined entry against each class’s own template', () => {
    const joint = entry('j', 4, 8, [C.c6b, C.c6c], [[S.maths, T.perera]]);
    const reversed = entry('r', 4, 8, [C.c6c, C.c6b], [[S.maths, T.perera]]);
    expect(warnings([joint], ctx)).toEqual([{ kind: 'orphaned', refId: 'j', classId: C.c6c, day: 4, detail: 'Fri P8 is outside the class template' }]);
    expect(warnings([reversed], ctx)).toEqual([{ kind: 'orphaned', refId: 'r', classId: C.c6c, day: 4, detail: 'Fri P8 is outside the class template' }]);
    expect(orphanedEntries([joint, reversed], ctx).map((e) => e.id)).toEqual(['j', 'r']);
  });
});

describe('setupUses', () => {
  it('names where a subject is used outside the timetable', () => {
    const extra = 's-extra';
    const withExtra: SchoolContext = {
      ...ctx,
      grades: ctx.grades.map((g, i) => (i === 0 ? { ...g, plan: [...g.plan, { kind: 'subject', subjectId: extra, perWeek: 1 }] } : g)),
      templates: ctx.templates.map((t, i) => (i === 0 ? { ...t, mode: 'same', rows: [...t.rows, { type: 'activity', start: '13:30', end: '14:00', subjectId: extra }] } : t)),
    };
    expect(setupUses('subject', extra, withExtra, entries)).toEqual({ gradePlans: 1, activities: 5 });
    expect(totalUses(setupUses('subject', extra, withExtra, entries))).toBe(6);
  });

  it('splits a teacher into timetable slots and class-teacher roles', () => {
    const uses = setupUses('teacher', T.ananda, ctx, entries);
    expect(uses.slots ?? 0).toBe(usageCount('teacher', T.ananda, ctx, entries));
    expect(uses.classTeacher ?? 0).toBe(ctx.classes.filter((c) => c.classTeacherId === T.ananda).length);
  });

  it('flags the default template and leaves out zero counts', () => {
    expect(setupUses('template', TPL.default, ctx, entries).defaultTemplate).toBe(1);
    expect(setupUses('subject', 's-none', ctx, [])).toEqual({});
  });
});
