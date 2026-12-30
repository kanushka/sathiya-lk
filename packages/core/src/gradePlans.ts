// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { STANDARD_SUBJECTS } from './standardSubjects';
import { knownSubjectShort } from './subjectShort';
import type { Bilingual, DefaultSubject, PlanItem, School, Subject } from './types';

export type MainLanguage = 'Sinhala' | 'Tamil';
export const SUGGEST_RELIGIONS = ['Buddhism', 'Saivaneri', 'Catholicism', 'Christianity', 'Islam'] as const;
export type SuggestReligion = (typeof SUGGEST_RELIGIONS)[number];
export type SuggestedItem =
  | { kind: 'subject'; name: string; perWeek: number; unit?: 'minutes' }
  | { kind: 'group'; key: string; nameEn: string; nameSi: string; options: string[]; perWeek: number };
export interface SuggestQuery { grade: number; yearLabel: string; language: MainLanguage; religion: SuggestReligion }

// First year of the new curriculum, grades 1 to 13. Grades 1–2 use the new plan in every year.
const NEW_FROM = [2026, 2027, 2028, 2029, 2030, 2027, 2028, 2029, 2030, 2029, 2030, 2031, 2032];

// Minutes a week. Columns: G1–2 new, G3–4 old, G5 old, G3–4 new, G5 new.
const PRIMARY: [string, number, number, number, number, number][] = [
  ['Mother Tongue', 300, 300, 300, 300, 300],
  ['Mathematics', 190, 300, 300, 280, 280],
  ['Environment-Related Activities', 0, 340, 450, 0, 0],
  ['Basic Science & Environment-Related Activities', 275, 0, 0, 280, 400],
  ['English', 50, 200, 185, 180, 210],
  ['Religion', 0, 120, 120, 0, 0],
  ['Religion & Value Education', 75, 0, 0, 120, 120],
  ['Second National Language', 30, 60, 60, 60, 60],
  ['Aesthetic Education', 50, 0, 0, 80, 80],
  ['Health & Physical Education', 0, 0, 0, 120, 120],
  ['Co-curricular Activities', 30, 30, 30, 30, 30],
  ['Optional Activities', 0, 0, 30, 0, 0],
];

// Periods a week. Columns: G6 and G7–9 new, G7–9 old, G10–11 old, G12, G13. '@' marks a row filled in from the query.
const SECONDARY: [string, number, number, number, number, number][] = [
  ['@main', 5, 5, 5, 0, 0],
  ['English', 5, 5, 5, 0, 0],
  ['Mathematics', 5, 5, 6, 0, 0],
  ['Science', 5, 5, 6, 0, 0],
  ['@religion', 2, 2, 2, 0, 0],
  ['History', 2, 2, 3, 0, 0],
  ['Geography', 1, 2, 0, 0, 0],
  ['Civic Education', 1, 2, 0, 0, 0],
  ['@second', 1, 2, 0, 0, 0],
  ['Health & Physical Education', 2, 2, 1, 0, 0],
  ['Information & Communication Technology', 2, 1, 0, 0, 0],
  ['Technology for Life', 2, 0, 0, 0, 0],
  ['Practical & Technical Skills', 0, 3, 0, 0, 0],
  ['Entrepreneurship & Financial Literacy', 1, 0, 0, 0, 0],
  ['Sports, Clubs & Societies', 1, 0, 0, 0, 0],
  ['Library', 1, 1, 1, 0, 0],
  ['@aesthetic', 3, 3, 0, 0, 0],
  ['@elective', 1, 0, 0, 0, 0],
  ['@group1', 0, 0, 3, 0, 0],
  ['@group2', 0, 0, 3, 0, 0],
  ['@group3', 0, 0, 3, 0, 0],
  ['General English', 0, 0, 0, 6, 6],
  ['General Information Technology', 0, 0, 0, 2, 0],
];

const GROUP_NAMES: Record<string, [string, string]> = {
  aesthetic: ['Aesthetic', 'සෞන්දර්ය'],
  elective: ['Elective', 'තේරීම් විෂයය'],
  group1: ['Subject group 1', 'විෂය කාණ්ඩය 1'],
  group2: ['Subject group 2', 'විෂය කාණ්ඩය 2'],
  group3: ['Subject group 3', 'විෂය කාණ්ඩය 3'],
};

function groupOptions(key: string, grade: number, year: number, language: MainLanguage): string[] {
  const tamil = language === 'Tamil';
  const aesthetic = [tamil ? 'Carnatic Music' : 'Eastern Music', 'Western Music', tamil ? 'Bharatha Natyam' : 'Dancing', 'Drama & Theatre', 'Art'];
  const literature = [`${language} Literature`, 'English Literature'];
  switch (key) {
    case 'aesthetic':
      return aesthetic;
    case 'group1':
      return ['Geography', 'Civic Education', 'Business & Accounting Studies', 'Entrepreneurship Studies'];
    case 'group2':
      return [...aesthetic, ...literature];
    case 'group3':
      return ['Information & Communication Technology', 'Agriculture', 'Home Economics', 'Health & Physical Education', 'Communication & Media Studies'];
    default:
      if (grade === 6 && year < 2029) return ['Mathematics', 'Science', 'Information & Communication Technology', 'Applied Technology', 'History', ...literature];
      return ['Additional Mathematics', 'Additional Science', 'Applied Technology', 'Applied Digital Technology', ...literature, ...(grade >= 8 ? ['Communication & Media Studies'] : [])];
  }
}

export function suggestedPlan({ grade, yearLabel, language, religion }: SuggestQuery): SuggestedItem[] | null {
  const year = Number(/\d{4}/.exec(yearLabel)?.[0]);
  const newFrom = NEW_FROM[grade - 1];
  if (!year || newFrom === undefined) return null;
  const isNew = grade <= 2 || year >= newFrom;
  if (grade >= 10 && isNew) return null;

  if (grade <= 5) {
    const col = grade <= 2 ? 1 : grade <= 4 ? (isNew ? 4 : 2) : isNew ? 5 : 3;
    return PRIMARY.flatMap((row) => (row[col] ? [{ kind: 'subject' as const, name: row[0], perWeek: row[col] as number, unit: 'minutes' as const }] : []));
  }

  const col = grade <= 9 ? (isNew ? 1 : 2) : grade <= 11 ? 3 : grade === 12 ? 4 : 5;
  const fromQuery: Record<string, string> = { '@main': language, '@second': language === 'Tamil' ? 'Sinhala' : 'Tamil', '@religion': religion };
  return SECONDARY.flatMap((row): SuggestedItem[] => {
    const perWeek = row[col] as number;
    if (!perWeek) return [];
    const name = fromQuery[row[0]] ?? row[0];
    if (!name.startsWith('@')) return [{ kind: 'subject', name, perWeek }];
    const key = name.slice(1);
    const [nameEn, nameSi] = GROUP_NAMES[key]!;
    return [{ kind: 'group', key, nameEn, nameSi, options: groupOptions(key, grade, year, language), perWeek }];
  });
}

export function asksLanguage(grade: number): boolean {
  return grade >= 6 && grade <= 11;
}

export function suggestDefaults(medium?: School['medium']): { language: MainLanguage; religion: SuggestReligion } {
  return medium?.find((m) => m !== 'en') === 'ta' ? { language: 'Tamil', religion: 'Saivaneri' } : { language: 'Sinhala', religion: 'Buddhism' };
}

export function suggestedFree(grade: number): number {
  if (grade === 13) return 4;
  return grade >= 10 && grade <= 12 ? 2 : 0;
}

const norm = (name: string | undefined) => (name ?? '').trim().toLowerCase();

const DEFAULTS = new Map(STANDARD_SUBJECTS.map((s) => [s.nameEn, s]));

function schoolSubject(d: DefaultSubject, subjects: Subject[]): Subject | undefined {
  return (
    subjects.find((s) => norm(s.nameEn) === norm(d.nameEn)) ??
    subjects.find((s) => norm(s.nameSi) === norm(d.nameSi)) ??
    subjects.find((s) => knownSubjectShort(s.nameEn) === d.short) ??
    subjects.find((s) => norm(s.nameEn) === norm(d.short))
  );
}

export function matchSuggestion(items: SuggestedItem[], subjects: Subject[]): { plan: PlanItem[]; missing: Bilingual[] } {
  const plan: PlanItem[] = [];
  const missing: Bilingual[] = [];
  const single = new Set<string>();
  const idOf = (name: string) => schoolSubject(DEFAULTS.get(name)!, subjects)?.id;
  for (const item of items) {
    if (item.kind === 'subject') {
      const subjectId = idOf(item.name);
      if (subjectId === undefined || single.has(subjectId)) {
        const { nameEn, nameSi } = DEFAULTS.get(item.name)!;
        missing.push({ nameEn, nameSi });
      } else {
        single.add(subjectId);
        plan.push({ kind: 'subject', subjectId, perWeek: item.perWeek, ...(item.unit && { unit: item.unit }) });
      }
    } else {
      const { key, nameEn, nameSi, perWeek } = item;
      const optionSubjectIds = [...new Set(item.options.flatMap((name) => idOf(name) ?? []))];
      if (optionSubjectIds.length === 0) missing.push({ nameEn, nameSi });
      else plan.push({ kind: 'group', key, nameEn, nameSi, optionSubjectIds, perWeek });
    }
  }
  return { plan, missing };
}
