// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { gradeOf } from './lookup';
import { effectivePlan, planKey } from './plan';
import { classPlacement } from './progress';
import type { Entry, PlanItem, SchoolContext } from './types';

export type SubjectClassSource = 'grade' | 'class' | 'timetable';

export interface SubjectClassUse {
  classId: string;
  className: string;
  gradeNumber: number | null;
  source: SubjectClassSource;
  group?: Extract<PlanItem, { kind: 'group' }>;
  placed: number;
  needed: number;
  unit: 'periods' | 'minutes';
}

const teaches = (item: PlanItem, subjectId: string) => (item.kind === 'subject' ? item.subjectId === subjectId : item.optionSubjectIds.includes(subjectId));

export function subjectClasses(subjectId: string, ctx: SchoolContext, entries: Entry[]): SubjectClassUse[] {
  const out: SubjectClassUse[] = [];
  for (const cls of ctx.classes) {
    const grade = gradeOf(ctx, cls);
    const base = { classId: cls.id, className: cls.name, gradeNumber: grade?.number ?? null };
    const item = grade ? effectivePlan(cls, grade).find((p) => teaches(p, subjectId)) : undefined;
    if (item) {
      const row = classPlacement(cls, entries, ctx).rows.find((r) => r.key === planKey(item));
      out.push({
        ...base,
        source: cls.planOverride ? 'class' : 'grade',
        ...(item.kind === 'group' && { group: item }),
        placed: row ? Math.min(row.placed, row.needed) : 0,
        needed: item.perWeek,
        unit: row?.unit ?? 'periods',
      });
      continue;
    }
    const placed = entries.filter((e) => e.classIds.includes(cls.id) && e.lessons.some((l) => l.subjectId === subjectId)).length;
    if (placed > 0) out.push({ ...base, source: 'timetable', placed, needed: 0, unit: 'periods' });
  }
  return out.sort(
    (a, b) => (a.gradeNumber ?? Infinity) - (b.gradeNumber ?? Infinity) || a.className.localeCompare(b.className, 'en', { numeric: true }),
  );
}
