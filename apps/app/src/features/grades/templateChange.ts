// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { DAY_INDEXES, periodsFor, type ClassTemplateSummary, type ClassTemplateTotal, type DayIndex, type Hhmm, type PeriodTemplate } from '@sathiya/core';

export interface TimeChange {
  period: number;
  before: { start: Hhmm; end: Hhmm } | null;
  after: { start: Hhmm; end: Hhmm } | null;
}

/** Periods whose time changes, with days that change the same way grouped together. */
export function periodTimeChanges(before: PeriodTemplate, after: PeriodTemplate): Array<{ days: DayIndex[]; rows: TimeChange[] }> {
  const groups = new Map<string, { days: DayIndex[]; rows: TimeChange[] }>();
  for (const day of DAY_INDEXES) {
    const was = periodsFor(before, day);
    const now = periodsFor(after, day);
    const rows = Array.from({ length: Math.max(was.length, now.length) }, (_, i): TimeChange => ({ period: i + 1, before: was[i] ?? null, after: now[i] ?? null })).filter(
      (r) => r.before?.start !== r.after?.start || r.before?.end !== r.after?.end,
    );
    if (rows.length === 0) continue;
    const key = JSON.stringify(rows);
    const group = groups.get(key);
    if (group) group.days.push(day);
    else groups.set(key, { days: [day], rows });
  }
  return [...groups.values()];
}

/** Subject totals, with classes that change the same way grouped together. */
export function totalGroups(summary: ClassTemplateSummary): Array<{ classIds: string[]; rows: ClassTemplateTotal[] }> {
  const groups = new Map<string, { classIds: string[]; rows: ClassTemplateTotal[] }>();
  for (const id of summary.classIds) {
    const rows = summary.totals.filter((r) => r.classId === id);
    if (rows.length === 0) continue;
    const key = JSON.stringify(rows.map(({ classId: _, ...r }) => r));
    const group = groups.get(key);
    if (group) group.classIds.push(id);
    else groups.set(key, { classIds: [id], rows });
  }
  return [...groups.values()];
}

export const leavesTarget = (r: ClassTemplateTotal): boolean => r.before === r.needed && r.after !== r.needed;
