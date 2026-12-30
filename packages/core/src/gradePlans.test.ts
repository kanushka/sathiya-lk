// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { describe, expect, it } from 'vitest';
import { subjectsForGrades } from './defaultSubjects';
import { asksLanguage, matchSuggestion, suggestDefaults, suggestedFree, suggestedPlan, type MainLanguage, type SuggestedItem, type SuggestReligion } from './gradePlans';
import { STANDARD_SUBJECTS } from './standardSubjects';
import { knownSubjectShort } from './subjectShort';

const q = (grade: number, yearLabel: string, language: MainLanguage = 'Sinhala', religion: SuggestReligion = 'Buddhism') =>
  suggestedPlan({ grade, yearLabel, language, religion });
const total = (p: SuggestedItem[] | null) => p && p.reduce((n, i) => n + i.perWeek, 0);

// One row per year, grades 1 to 13. Grades 1–5 are minutes, 6–13 are periods.
it.each([
  ['2026', [1000, 1000, 1350, 1350, 1475, 40, 40, 40, 40, 38, 38, 8, 6]],
  ['2027', [1000, 1000, 1350, 1350, 1475, 40, 40, 40, 40, 38, 38, 8, 6]],
  ['2028', [1000, 1000, 1450, 1350, 1475, 40, 40, 40, 40, 38, 38, 8, 6]],
  ['2029', [1000, 1000, 1450, 1450, 1475, 40, 40, 40, 40, null, 38, 8, 6]],
  ['2030', [1000, 1000, 1450, 1450, 1600, 40, 40, 40, 40, null, null, 8, 6]],
  ['2031', [1000, 1000, 1450, 1450, 1600, 40, 40, 40, 40, null, null, null, 6]],
  ['2032', [1000, 1000, 1450, 1450, 1600, 40, 40, 40, 40, null, null, null, null]],
])('%s totals', (year, want) => {
  expect(want.map((_, i) => total(q(i + 1, year)))).toEqual(want);
});
it.each([[6, '2026', true], [6, '2027', false], [7, '2027', true], [7, '2028', false], [9, '2029', true], [9, '2030', false]])(
  'grade %i in %s has Practical & Technical Skills: %s', (g, y, old) => {
    expect(q(g, y)!.some((i) => i.kind === 'subject' && i.name === 'Practical & Technical Skills')).toBe(old);
  });
it('returns null for an unreadable year', () => expect(q(6, 'next')).toBeNull());
it('uses only subjects from the grade band', () => {
  for (const y of ['2026', '2027', '2028', '2029', '2030']) for (let g = 1; g <= 13; g++) for (const l of ['Sinhala', 'Tamil'] as const) {
    const band = new Set(subjectsForGrades(STANDARD_SUBJECTS, [g]).map((s) => s.nameEn));
    for (const i of q(g, y, l) ?? []) for (const n of i.kind === 'group' ? i.options : [i.name]) expect(band).toContain(n);
  }
});
it('Tamil medium swaps the languages and the aesthetic options', () => {
  const p = q(6, '2027', 'Tamil', 'Saivaneri')!;
  expect(p).toContainEqual({ kind: 'subject', name: 'Tamil', perWeek: 5 });
  expect(p).toContainEqual({ kind: 'subject', name: 'Sinhala', perWeek: 1 });
  expect(p).toContainEqual({ kind: 'subject', name: 'Saivaneri', perWeek: 2 });
  expect(p.find((i) => i.kind === 'group' && i.key === 'aesthetic')).toMatchObject({ options: ['Carnatic Music', 'Western Music', 'Bharatha Natyam', 'Drama & Theatre', 'Art'] });
});
it('grade 6 electives change in 2029, and Media starts at grade 8', () => {
  const opts = (g: number, y: string) => (q(g, y)!.find((i) => i.kind === 'group' && i.key === 'elective') as { options: string[] }).options;
  expect(opts(6, '2028')).toContain('Mathematics');
  expect(opts(6, '2029')).toContain('Additional Mathematics');
  expect(opts(7, '2029')).not.toContain('Communication & Media Studies');
  expect(opts(8, '2029')).toContain('Communication & Media Studies');
});
it('defaults follow the first Sinhala or Tamil medium', () => {
  expect(suggestDefaults(['en', 'ta'])).toEqual({ language: 'Tamil', religion: 'Saivaneri' });
  expect(suggestDefaults(undefined)).toEqual({ language: 'Sinhala', religion: 'Buddhism' });
});

const all = STANDARD_SUBJECTS.map((s, i) => ({ ...s, id: `s${i}` }));
const without = (...n: string[]) => all.filter((s) => !n.includes(s.nameEn));
it('skips a missing subject and names it', () => {
  const r = matchSuggestion(q(6, '2027')!, without('Technology for Life'));
  expect(r.plan.reduce((n, p) => n + p.perWeek, 0)).toBe(38);
  expect(r.missing.map((m) => m.nameEn)).toEqual(['Technology for Life']);
});
it('drops a missing option silently, and skips and names an empty group', () => {
  expect(matchSuggestion(q(6, '2027')!, without('Art')).missing).toEqual([]);
  const r = matchSuggestion(q(6, '2027')!, without('Eastern Music', 'Western Music', 'Dancing', 'Drama & Theatre', 'Art'));
  expect(r.missing.map((m) => m.nameEn)).toEqual(['Aesthetic']);
});
it('matches a known alias and a Sinhala-only name', () => {
  const own = [{ id: 'm', nameEn: 'Maths', short: 'M1', color: '#fff' }, { id: 's', nameEn: '', nameSi: 'විද්‍යාව', short: 'S1', color: '#fff' }];
  expect(matchSuggestion(q(6, '2027')!, own).plan).toEqual(expect.arrayContaining([
    { kind: 'subject', subjectId: 'm', perWeek: 5 }, { kind: 'subject', subjectId: 's', perWeek: 5 }]));
});
it('matches an English name that is the short name of the default', () => {
  const own = (nameEn: string) => [{ id: 'x', nameEn, short: 'X1', color: '#fff' }];
  for (const [nameEn, perWeek] of [[' ict ', 2], ['HPE', 2], ['Geo', 1], ['Sci', 5], ['eng', 5], ['Civics', 1]] as const) {
    expect(matchSuggestion(q(6, '2029')!, own(nameEn)).plan, nameEn).toEqual([{ kind: 'subject', subjectId: 'x', perWeek }]);
  }
});
it('prefers the full name to the short name', () => {
  const own = [{ id: 'short', nameEn: 'Sci', short: 'S1', color: '#fff' }, { id: 'full', nameEn: 'Science', short: 'S2', color: '#fff' }];
  expect(matchSuggestion([{ kind: 'subject', name: 'Science', perWeek: 5 }], own).plan).toEqual([{ kind: 'subject', subjectId: 'full', perWeek: 5 }]);
});
it('uses one school subject once alone and once in each group', () => {
  const own = [{ id: 'x', nameEn: 'Art', nameSi: STANDARD_SUBJECTS.find((s) => s.nameEn === 'Dancing')!.nameSi, short: 'X1', color: '#fff' }];
  const group = (key: string) => ({ kind: 'group' as const, key, nameEn: key, nameSi: key, options: ['Dancing', 'Art'], perWeek: 3 });
  const r = matchSuggestion([{ kind: 'subject', name: 'Art', perWeek: 2 }, { kind: 'subject', name: 'Dancing', perWeek: 1 }, group('a'), group('b')], own);
  expect(r.plan).toEqual([
    { kind: 'subject', subjectId: 'x', perWeek: 2 },
    { kind: 'group', key: 'a', nameEn: 'a', nameSi: 'a', optionSubjectIds: ['x'], perWeek: 3 },
    { kind: 'group', key: 'b', nameEn: 'b', nameSi: 'b', optionSubjectIds: ['x'], perWeek: 3 },
  ]);
  expect(r.missing.map((m) => m.nameEn)).toEqual(['Dancing']);
});
it('does not match on a generated short name', () => {
  expect(matchSuggestion(q(6, '2027')!, [{ id: 'x', nameEn: 'Social Cultural Studies', short: 'SCS', color: '#fff' }]).plan).toEqual([]);
});
it('keeps minutes on timed items', () => {
  expect(matchSuggestion(q(3, '2027')!, all).plan[0]).toMatchObject({ kind: 'subject', perWeek: 300, unit: 'minutes' });
});
it('asks for a language in grades 6 to 11 only', () => {
  expect([5, 6, 11, 12].map(asksLanguage)).toEqual([false, true, true, false]);
});
it('suggests free periods for senior grades', () => {
  expect([9, 10, 11, 12, 13].map(suggestedFree)).toEqual([0, 2, 2, 2, 4]);
});
it('knows only listed short names', () => {
  expect(knownSubjectShort('  maths ')).toBe('Math');
  expect(knownSubjectShort('Civics')).toBe('Civ');
  expect(knownSubjectShort('Home Science')).toBeUndefined();
  expect(knownSubjectShort('')).toBeUndefined();
});
