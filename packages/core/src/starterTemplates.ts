// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { Grade, PeriodTemplate, SchoolClass, TemplateRow } from './types';

export type StarterTemplate = Omit<PeriodTemplate, 'id'> & { grades: number[] };

const p = (start: string, end: string): TemplateRow => ({ type: 'period', start, end });
const interval = (start: string, end: string): TemplateRow => ({ type: 'interval', start, end });
const activity = (start: string, end: string, nameEn: string, nameSi: string): TemplateRow => ({ type: 'activity', start, end, nameEn, nameSi });

const assembly = (end: string) => activity('07:30', end, 'Morning assembly', 'උදෑසන රැස්වීම');
const FITNESS = 'Physical fitness';
const fitness = (start: string, end: string) => activity(start, end, FITNESS, 'ශරීර සුවතා');
const meal = (start: string, end: string) => activity(start, end, 'Meal time', 'ආහාර ගැනීම');
const attendance = (start: string, end: string) => activity(start, end, 'Attendance', 'පැමිණීම ලකුණු කිරීම');

const SECONDARY = 'Grades 6–13';

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    name: 'Grades 1–2',
    isDefault: false,
    mode: 'same',
    grades: [1, 2],
    rows: [
      assembly('07:45'),
      fitness('07:45', '07:55'),
      meal('07:55', '08:15'),
      p('08:15', '09:15'),
      p('09:15', '09:30'),
      p('09:30', '10:00'),
      p('10:00', '10:10'),
      interval('10:10', '10:20'),
      p('10:20', '11:15'),
      p('11:15', '11:25'),
      p('11:25', '11:45'),
    ],
  },
  {
    name: 'Grades 3–4',
    isDefault: false,
    mode: 'same',
    grades: [3, 4],
    rows: [
      assembly('07:45'),
      fitness('07:45', '08:05'),
      meal('08:05', '08:20'),
      p('08:20', '08:50'),
      p('08:50', '09:20'),
      p('09:20', '09:50'),
      p('09:50', '10:20'),
      p('10:20', '10:50'),
      interval('10:50', '11:00'),
      p('11:00', '11:40'),
      p('11:40', '12:20'),
      p('12:20', '13:00'),
    ],
  },
  {
    name: 'Grade 5',
    isDefault: false,
    mode: 'same',
    grades: [5],
    rows: [
      assembly('07:45'),
      fitness('07:45', '08:10'),
      meal('08:10', '08:25'),
      p('08:25', '08:55'),
      p('08:55', '09:25'),
      p('09:25', '09:55'),
      p('09:55', '10:25'),
      interval('10:25', '10:35'),
      p('10:35', '11:05'),
      p('11:05', '11:35'),
      p('11:35', '12:05'),
      p('12:05', '12:35'),
      p('12:35', '13:05'),
      p('13:05', '13:30'),
    ],
  },
  {
    name: SECONDARY,
    isDefault: false,
    mode: 'same',
    grades: [6, 7, 8, 9, 10, 11, 12, 13],
    rows: [
      assembly('07:45'),
      attendance('07:45', '07:50'),
      p('07:50', '08:30'),
      p('08:30', '09:10'),
      p('09:10', '09:50'),
      p('09:50', '10:30'),
      interval('10:30', '10:50'),
      p('10:50', '11:30'),
      p('11:30', '12:10'),
      p('12:10', '12:50'),
      p('12:50', '13:30'),
    ],
  },
];

// The circular's primary day only adds up when fitness time counts as Health & Physical Education, so that subject is linked to it.
export function starterTemplates(schoolGrades: number[], fitnessSubjectId?: string): Omit<PeriodTemplate, 'id'>[] {
  const taught = STARTER_TEMPLATES.filter((t) => t.grades.some((g) => schoolGrades.includes(g)));
  // Teacher views and pins use the default template as their grid, so a primary school takes its longest day.
  const fallback = taught.find((t) => t.name === SECONDARY) ?? taught.at(-1);
  const link = (r: TemplateRow): TemplateRow => (fitnessSubjectId && r.nameEn === FITNESS ? { ...r, subjectId: fitnessSubjectId } : r);
  return taught.map((t) => ({ ...t, rows: t.rows.map(link), isDefault: t === fallback }));
}

export function templateForNewClass(grade: Grade, classes: SchoolClass[], templates: PeriodTemplate[]): PeriodTemplate | undefined {
  const last = classes.filter((c) => c.gradeId === grade.id).sort((a, b) => a.name.localeCompare(b.name)).at(-1);
  return (
    templates.find((t) => t.id === last?.templateId) ??
    templates.find((t) => t.grades?.includes(grade.number)) ??
    templates.find((t) => t.isDefault) ??
    templates[0]
  );
}
