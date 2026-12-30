// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { describe, expect, it } from 'vitest';
import { STARTER_TEMPLATES, starterTemplates, templateForNewClass } from './starterTemplates';
import { matchSuggestion, suggestedPlan } from './gradePlans';
import { activityCredit } from './progress';
import { STANDARD_SUBJECTS } from './standardSubjects';
import { validateTemplate } from './templateValidate';
import { toMinutes } from './time';

const lesson = (name: string) => STARTER_TEMPLATES.find((t) => t.name === name)!.rows.filter((r) => r.type === 'period').reduce((n, r) => n + toMinutes(r.end) - toMinutes(r.start), 0);

describe('starterTemplates', () => {
  it('passes template validation', () => {
    for (const t of STARTER_TEMPLATES) expect(validateTemplate(t)).toEqual([]);
  });

  it('gives the circular minutes a day', () => {
    expect(['Grades 1–2', 'Grades 3–4', 'Grades 6–13'].map(lesson)).toEqual([200, 270, 320]);
  });

  it('ends at the right time', () => {
    expect(STARTER_TEMPLATES.map((t) => [t.name, t.rows.at(-1)!.end])).toEqual([['Grades 1–2', '11:45'], ['Grades 3–4', '13:00'], ['Grade 5', '13:30'], ['Grades 6–13', '13:30']]);
  });

  it('picks the templates whose grades the school teaches and keeps their grades', () => {
    expect(starterTemplates([6, 7, 8]).map((t) => t.name)).toEqual(['Grades 6–13']);
    expect(starterTemplates([4, 5, 6]).map((t) => t.name)).toEqual(['Grades 3–4', 'Grade 5', 'Grades 6–13']);
    expect(starterTemplates([13])[0]!.grades).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it.each([[[1, 2, 3, 4, 5], 'Grade 5'], [[1, 2, 3, 4], 'Grades 3–4'], [[4, 5, 6], 'Grades 6–13'], [[6, 7], 'Grades 6–13'], [[5], 'Grade 5']])('%j has one default', (grades, name) => {
    expect(starterTemplates(grades).filter((t) => t.isDefault).map((t) => t.name)).toEqual([name]);
  });
});

describe('templateForNewClass', () => {
  it('chooses the last class, then the grade, then the default', () => {
    const tpls = starterTemplates([1, 2, 3, 4, 5, 6]).map((t, i) => ({ ...t, id: `t${i}` }));
    const g3 = { id: 'g3', number: 3, plan: [] };
    const cls = (name: string, templateId: string) => ({ id: name, gradeId: 'g3', name, templateId });
    expect(templateForNewClass(g3, [cls('3B', 't3'), cls('3A', 't0')], tpls)?.id).toBe('t3');
    expect(templateForNewClass(g3, [], tpls)?.name).toBe('Grades 3–4');
    expect(templateForNewClass(g3, [cls('3A', 'gone')], tpls)?.name).toBe('Grades 3–4');
    expect(templateForNewClass(g3, [], tpls.map(({ grades: _, ...t }) => t))?.name).toBe('Grades 6–13');
  });

  it('ignores other grades and falls back to the first template, or none', () => {
    const tpls = starterTemplates([1, 3]).map((t, i) => ({ ...t, id: `t${i}`, isDefault: false }));
    const g9 = { id: 'g9', number: 9, plan: [] };
    expect(templateForNewClass(g9, [{ id: 'c', gradeId: 'g3', name: '3A', templateId: 't1' }], tpls)?.id).toBe('t0');
    expect(templateForNewClass(g9, [], [])).toBeUndefined();
  });
});

it.each([[3, '2028', 'Grades 3–4', 0], [4, '2029', 'Grades 3–4', 0], [5, '2030', 'Grade 5', 5]])('grade %i in %s needs %s lesson time plus %i minutes', (grade, yearLabel, name, over) => {
  const subjects = STANDARD_SUBJECTS.map((d, i) => ({ ...d, id: `s${i}` }));
  const hpe = subjects.find((d) => d.short === 'HPE')!;
  const template = { ...starterTemplates([grade], hpe.id).find((t) => t.name === name)!, id: 't' };
  const { plan } = matchSuggestion(suggestedPlan({ grade, yearLabel, language: 'Sinhala', religion: 'Buddhism' })!, subjects);
  const needed = plan.reduce((n, item) => n + Math.max(0, item.perWeek - activityCredit(template, item)), 0);
  expect(needed - lesson(name) * 5).toBe(over);
});
it('leaves fitness unlinked without a subject', () => {
  expect(starterTemplates([5])[0]!.rows.some((r) => 'subjectId' in r)).toBe(false);
});
