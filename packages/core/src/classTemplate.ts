// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { findConflicts, type Conflict } from './clash';
import { templateOf } from './lookup';
import { classPlacement } from './progress';
import { periodsFor } from './time';
import type { DayIndex, Entry, Hhmm, SchoolClass, SchoolContext } from './types';
import type { AmountUnit } from './units';

export interface ClassTemplateLesson { entryId: string; day: DayIndex; period: number; classIds: string[]; subjectId: string; groupKey?: string }
export interface ClassTemplateClashSide { entryId: string; classIds: string[]; period: number; start: Hhmm; end: Hhmm }
export interface ClassTemplateClash { kind: Conflict['kind']; id: string; day: DayIndex; sides: [ClassTemplateClashSide, ClassTemplateClashSide] }
export interface ClassTemplateTotal { classId: string; key: string; unit: AmountUnit; before: number; after: number; needed: number }
export interface ClassTemplateSummary {
  /** The classes that change together: the ones asked for and every class that shares a lesson with them. */
  classIds: string[];
  lessons: number;
  /** Lessons that fit now and would fall outside the new template. */
  outside: ClassTemplateLesson[];
  /** Clashes the change would create. */
  clashes: ClassTemplateClash[];
  /** Plan items whose placed amount changes. */
  totals: ClassTemplateTotal[];
  /** Label of an older published year that also has lessons for these classes. */
  olderPublished?: string;
}

/** A shared lesson has one time, so its classes must keep the same template. */
export function classesSharingLessons(classIds: string[], entries: Entry[]): string[] {
  const out = new Set(classIds);
  let size: number;
  do {
    size = out.size;
    for (const e of entries) if (e.classIds.some((id) => out.has(id))) for (const id of e.classIds) out.add(id);
  } while (out.size > size);
  return [...out];
}

function slotOf(e: Entry, ctx: SchoolContext): { start: Hhmm; end: Hhmm } | undefined {
  const cls = ctx.classes.find((c) => c.id === e.classIds[0]);
  const template = cls && templateOf(ctx, cls);
  const slot = template && periodsFor(template, e.day).find((p) => p.period === e.period);
  return slot && { start: slot.start, end: slot.end };
}

const pairKey = (c: Conflict, entryId: string): string => [c.kind, c.id, ...[c.entryId, entryId].sort()].join('|');

export function changeClassTemplate(args: { ctx: SchoolContext; entries: Entry[]; classIds: string[]; templateId: string }): ClassTemplateSummary {
  const { ctx, entries, templateId } = args;
  const isChanging = (c: SchoolClass) => c.templateId !== templateId;
  const asked = ctx.classes.filter((c) => args.classIds.includes(c.id) && isChanging(c)).map((c) => c.id);
  const wanted = new Set(classesSharingLessons(asked, entries));
  const changing = ctx.classes.filter((c) => wanted.has(c.id) && isChanging(c));
  const ids = new Set(changing.map((c) => c.id));
  const next: SchoolContext = { ...ctx, classes: ctx.classes.map((c) => (ids.has(c.id) ? { ...c, templateId } : c)) };
  const own = entries.filter((e) => e.classIds.some((id) => ids.has(id)));

  const outside: ClassTemplateLesson[] = [];
  const clashes = new Map<string, ClassTemplateClash>();
  const byId = new Map(entries.map((e) => [e.id, e]));
  const side = (e: Entry): ClassTemplateClashSide => ({ entryId: e.id, classIds: e.classIds, period: e.period, ...slotOf(e, next)! });
  for (const e of own) {
    if (slotOf(e, ctx) && !slotOf(e, next)) {
      outside.push({ entryId: e.id, day: e.day, period: e.period, classIds: e.classIds, subjectId: e.lessons[0]?.subjectId ?? '', ...(e.groupKey === undefined ? {} : { groupKey: e.groupKey }) });
    }
    const already = new Set(findConflicts(e, entries, ctx).map((c) => pairKey(c, e.id)));
    for (const c of findConflicts(e, entries, next)) {
      const key = pairKey(c, e.id);
      if (!already.has(key) && !clashes.has(key)) clashes.set(key, { kind: c.kind, id: c.id, day: e.day, sides: [side(e), side(byId.get(c.entryId)!)] });
    }
  }

  const totals = changing.flatMap((cls) => {
    const before = new Map(classPlacement(cls, entries, ctx).rows.map((r) => [r.key, r.placed]));
    return classPlacement({ ...cls, templateId }, entries, next).rows.flatMap((r): ClassTemplateTotal[] => {
      const was = before.get(r.key) ?? 0;
      return was === r.placed ? [] : [{ classId: cls.id, key: r.key, unit: r.unit, before: was, after: r.placed, needed: r.needed }];
    });
  });

  const bySlot = (a: { day: number; period: number }, b: { day: number; period: number }) => a.day - b.day || a.period - b.period;
  return {
    classIds: [...ids],
    lessons: own.length,
    outside: outside.sort(bySlot),
    clashes: [...clashes.values()].sort((a, b) => bySlot({ day: a.day, period: a.sides[0].period }, { day: b.day, period: b.sides[0].period })),
    totals,
  };
}

export const classTemplateChangeIsBlocked = (s: ClassTemplateSummary): boolean => s.outside.length + s.clashes.length > 0;

export const classTemplateChangeIsQuiet = (s: ClassTemplateSummary): boolean => s.lessons === 0 && s.olderPublished === undefined;
