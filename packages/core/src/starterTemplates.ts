// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { PeriodTemplate, TemplateRow } from './types';

export type StarterTemplate = Omit<PeriodTemplate, 'id'> & { grades: number[] };

const p = (start: string, end: string): TemplateRow => ({ type: 'period', start, end });
const interval = (start: string, end: string): TemplateRow => ({ type: 'interval', start, end });
const activity = (start: string, end: string, nameEn: string, nameSi: string): TemplateRow => ({ type: 'activity', start, end, nameEn, nameSi });

const assembly = (end: string) => activity('07:30', end, 'Morning assembly', 'උදෑසන රැස්වීම');
const fitness = (start: string, end: string) => activity(start, end, 'Physical fitness', 'ශරීර සුවතා');
const meal = (start: string, end: string) => activity(start, end, 'Meal time', 'ආහාර ගැනීම');

export const PRIMARY_STARTER_TEMPLATES: StarterTemplate[] = [
  {
    name: 'Grades 1–2',
    isDefault: false,
    mode: 'same',
    grades: [1, 2],
    rows: [
      assembly('07:45'),
      fitness('07:45', '08:05'),
      meal('08:05', '08:25'),
      p('08:25', '08:55'),
      p('08:55', '09:25'),
      p('09:25', '10:05'),
      p('10:05', '10:35'),
      interval('10:35', '10:45'),
      p('10:45', '11:10'),
      p('11:10', '11:25'),
      p('11:25', '11:35'),
      p('11:35', '11:45'),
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
      p('13:00', '13:30'),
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
];

export function primaryStarterTemplates(schoolGrades: number[]): Omit<PeriodTemplate, 'id'>[] {
  return PRIMARY_STARTER_TEMPLATES.filter((t) => t.grades.some((g) => schoolGrades.includes(g))).map(({ grades: _, ...t }) => t);
}
