// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { describe, expect, it } from 'vitest';
import { changeClassTemplate, classesSharingLessons, classTemplateChangeIsBlocked, classTemplateChangeIsQuiet } from './classTemplate';
import { C, ctx, entry, G, S, T, TPL } from './fixtures';
import type { Entry, SchoolContext } from './types';

const timed: SchoolContext = {
  ...ctx,
  grades: ctx.grades.map((g) => (g.id === G.g1 ? { ...g, plan: [{ kind: 'subject', subjectId: S.maths, perWeek: 40, unit: 'minutes' }, { kind: 'subject', subjectId: S.english, perWeek: 1 }] } : g)),
};
const run = (classIds: string[], templateId: string, entries: Entry[], c: SchoolContext = ctx) => changeClassTemplate({ ctx: c, entries, classIds, templateId });

describe('changeClassTemplate', () => {
  it('is quiet for a class with no lessons', () => {
    const s = run([C.c1a], TPL.default, [entry('x', 0, 1, [C.c6a], [[S.maths, T.bandara]])]);
    expect(s).toEqual({ classIds: [C.c1a], lessons: 0, outside: [], clashes: [], totals: [] });
    expect(classTemplateChangeIsQuiet(s)).toBe(true);
    expect(classTemplateChangeIsQuiet({ ...s, olderPublished: '2026' })).toBe(false);
  });

  it('changes nothing when the class already uses the template', () => {
    expect(run([C.c1a], TPL.primary, [entry('x', 0, 1, [C.c1a], [[S.maths, null]])]).classIds).toEqual([]);
  });

  it('reports the plan items whose time changes, and leaves period targets alone', () => {
    const s = run([C.c1a], TPL.default, [entry('m', 0, 5, [C.c1a], [[S.maths, null]]), entry('e', 1, 5, [C.c1a], [[S.english, null]])], timed);
    expect(s.totals).toEqual([{ classId: C.c1a, key: `subject:${S.maths}`, unit: 'minutes', before: 25, after: 40, needed: 40 }]);
    expect(s.lessons).toBe(2);
    expect(classTemplateChangeIsBlocked(s)).toBe(false);
  });

  it('blocks lessons that fall outside, but not ones that already did', () => {
    const s = run([C.c6a], TPL.primary, [entry('p8', 0, 8, [C.c6a], [[S.maths, null]]), entry('p9', 0, 9, [C.c6a], [[S.maths, null]])]);
    expect(s.outside).toEqual([{ entryId: 'p8', day: 0, period: 8, classIds: [C.c6a], subjectId: S.maths }]);
    expect(classTemplateChangeIsBlocked(s)).toBe(true);
  });

  it('blocks a new teacher clash once, with both times', () => {
    const s = run([C.c1a], TPL.default, [entry('a', 0, 5, [C.c1a], [[S.maths, T.perera]]), entry('b', 0, 5, [C.c6a], [[S.maths, T.perera]])], {
      ...ctx,
      classes: ctx.classes.map((c) => (c.id === C.c6a ? { ...c, templateId: TPL.default } : c)),
      templates: ctx.templates.map((t) => (t.id === TPL.primary ? { ...t, rows: t.rows.map((r) => (r.start === '10:40' ? { ...r, start: '10:20', end: '10:45' } : r)) } : t)),
    });
    expect(s.clashes).toEqual([
      {
        kind: 'teacher',
        id: T.perera,
        day: 0,
        sides: [
          { entryId: 'a', classIds: [C.c1a], period: 5, start: '10:50', end: '11:30' },
          { entryId: 'b', classIds: [C.c6a], period: 5, start: '10:50', end: '11:30' },
        ],
      },
    ]);
  });

  it('lets a clash that is already there through', () => {
    const s = run([C.c1a], TPL.default, [entry('a', 0, 1, [C.c1a], [[S.maths, T.perera]]), entry('b', 0, 1, [C.c6a], [[S.maths, T.perera]])]);
    expect(s.clashes).toEqual([]);
  });

  it('compares classes changing together on the new template', () => {
    const lessons = [entry('a', 0, 5, [C.c6a], [[S.maths, T.perera]]), entry('b', 0, 6, [C.c6b], [[S.maths, T.perera]])];
    expect(run([C.c6a], TPL.primary, lessons).clashes).toEqual([]);
    expect(run([C.c6b], TPL.primary, lessons).clashes).toHaveLength(1);
    expect(run([C.c6a, C.c6b], TPL.primary, lessons).clashes).toEqual([]);
  });

  it('takes along every class that shares a lesson', () => {
    const shared = [entry('ab', 0, 1, [C.c6a, C.c6b], [[S.maths, null]]), entry('bc', 0, 2, [C.c6b, C.c6c], [[S.maths, null]])];
    expect(classesSharingLessons([C.c6a], shared).sort()).toEqual([C.c6a, C.c6b, C.c6c]);
    expect(run([C.c6a], TPL.primary, shared).classIds).toEqual([C.c6a, C.c6b, C.c6c]);
  });
});
