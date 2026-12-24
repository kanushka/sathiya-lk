// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { effectivePlan, pickName, preferredTeacherFor, teacherDisplayName, type Entry, type Lang, type PlanItem, type SchoolContext, type Subject, type TeacherOption } from '@sathiya/core';
import type { TFunction } from 'i18next';
import type { CellView } from './Cell';
import { busyLabel, classNames, groupName } from './conflictLabel';

export { classNames };

export function subjectShort(s: Subject, lang: Lang): string {
  return lang === 'si' ? pickName(s, lang) : s.short;
}

export function planItemColor(item: PlanItem, ctx: SchoolContext): string {
  const id = item.kind === 'subject' ? item.subjectId : item.optionSubjectIds[0];
  return ctx.subjects.find((s) => s.id === id)?.color ?? '#E9E9E9';
}

export function planItemName(item: PlanItem, ctx: SchoolContext, lang: Lang): string {
  if (item.kind === 'group') return pickName(item, lang);
  const s = ctx.subjects.find((x) => x.id === item.subjectId);
  return s ? pickName(s, lang) : item.subjectId;
}


export function teacherReason(t: TFunction, o: TeacherOption, ctx: SchoolContext, lang: Lang, grade: number | string): string {
  if (o.reason === 'busy') {
    return busyLabel(t, { kind: 'teacher', classIds: o.busyWith?.classIds ?? [], subjectId: o.busyWith?.subjectId ?? '', teacherId: o.teacher.id }, ctx, lang);
  }
  if (o.reason === 'limit') return t('block.limit', { load: o.loadToday, max: o.teacher.maxPerDay });
  return t('block.notQualified', { grade });
}

export function limitWarning(t: TFunction, load: number, max: number): string {
  return t('block.limitWarn', { load, max });
}

/** Set when another teacher already takes this subject in one of the classes. */
export function secondTeacherWarning(
  t: TFunction,
  args: { ctx: SchoolContext; entries: Entry[]; classIds: string[]; subjectId: string; teacherId?: string; excludeEntryId?: string },
  lang: Lang,
): string | null {
  const { ctx, entries, classIds, subjectId, teacherId, excludeEntryId } = args;
  for (const classId of classIds) {
    const id = preferredTeacherFor({ entries, classId, subjectId, ...(excludeEntryId ? { excludeEntryId } : {}) });
    const teacher = id !== teacherId ? ctx.teachers.find((x) => x.id === id) : undefined;
    const subject = ctx.subjects.find((s) => s.id === subjectId);
    if (!teacher || !subject) continue;
    return t('assign.secondTeacher', { teacher: teacherDisplayName(teacher, lang), subject: pickName(subject, lang), class: classNames(ctx, [classId]) });
  }
  return null;
}

export function teachesAtAll(o: TeacherOption, subjectId: string): boolean {
  return o.reason !== 'not-qualified' || o.teacher.subjectIds.includes(subjectId);
}

export function lessonName(e: Entry, ctx: SchoolContext, lang: Lang, teacherId?: string): string {
  if (e.groupKey !== undefined) {
    const cls = ctx.classes.find((c) => c.id === e.classIds[0]);
    const grade = cls && ctx.grades.find((g) => g.id === cls.gradeId);
    return groupName(ctx, e.groupKey, lang, grade && effectivePlan(cls, grade)) ?? e.groupKey;
  }
  const id = (e.lessons.find((l) => l.teacherId === teacherId) ?? e.lessons[0])?.subjectId ?? '';
  const s = ctx.subjects.find((x) => x.id === id);
  return s ? pickName(s, lang) : id;
}

export function classCellView(e: Entry, ctx: SchoolContext, lang: Lang, t: TFunction, plan: PlanItem[] = []): CellView {
  const teacherName = (id: string | null | undefined) => {
    const teacher = id ? ctx.teachers.find((x) => x.id === id) : undefined;
    return teacher ? teacherDisplayName(teacher, lang) : t('cell.noTeacher');
  };
  const joined = e.classIds.length > 1 ? classNames(ctx, e.classIds) : null;
  if (e.groupKey !== undefined) {
    const group = plan
      .concat(ctx.grades.flatMap((g) => g.plan))
      .concat(ctx.classes.flatMap((c) => c.planOverride ?? []))
      .find((p): p is Extract<PlanItem, { kind: 'group' }> => p.kind === 'group' && p.key === e.groupKey);
    const first = ctx.subjects.find((s) => s.id === e.lessons[0]?.subjectId);
    return {
      title: group ? pickName(group, lang) : e.groupKey,
      sub: joined ? t('cell.joined', { classes: joined }) : t('cell.groupTeachers', { count: e.lessons.length }),
      color: (group && planItemColor(group, ctx)) ?? first?.color ?? '#E9E9E9',
      isGroup: true,
    };
  }
  const lesson = e.lessons[0];
  const s = ctx.subjects.find((x) => x.id === lesson?.subjectId);
  const teacher = teacherName(lesson?.teacherId);
  return {
    title: s ? subjectShort(s, lang) : (lesson?.subjectId ?? ''),
    sub: joined ? t('cell.combined', { classes: joined, teacher }) : teacher,
    color: s?.color ?? '#E9E9E9',
    isGroup: false,
  };
}
