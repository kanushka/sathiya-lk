// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { overlaps, windowOf } from './time';
import type { Entry, EntryDraft, SchoolContext } from './types';

export interface Conflict { kind: 'teacher' | 'class'; id: string; entryId: string }

export function entryWindow(e: EntryDraft, ctx: SchoolContext): { start: number; end: number } | null {
  const classId = e.classIds[0];
  const cls = ctx.classes.find((c) => c.id === classId);
  const template = cls && ctx.templates.find((t) => t.id === cls.templateId);
  return template ? windowOf(template, e.day, e.period) : null;
}

function lessonTeachers(e: EntryDraft): string[] {
  const ids: string[] = [];
  for (const l of e.lessons) if (l.teacherId !== null && !ids.includes(l.teacherId)) ids.push(l.teacherId);
  return ids;
}

export function withTeacherIds(draft: EntryDraft): EntryDraft & { teacherIds: string[] } {
  return { ...draft, teacherIds: lessonTeachers(draft) };
}

export function findConflicts(draft: EntryDraft, existing: Entry[], ctx: SchoolContext): Conflict[] {
  const window = entryWindow(draft, ctx);
  if (!window) return [];
  const teachers = lessonTeachers(draft);
  const classIds = [...new Set(draft.classIds)];
  const out: Conflict[] = [];
  for (const e of existing) {
    if (draft.id !== undefined && e.id === draft.id) continue;
    if (e.day !== draft.day) continue;
    const other = entryWindow(e, ctx);
    if (!other || !overlaps(window, other)) continue;
    const otherTeachers = new Set(lessonTeachers(e));
    for (const t of teachers) if (otherTeachers.has(t)) out.push({ kind: 'teacher', id: t, entryId: e.id });
    for (const c of classIds) if (e.classIds.includes(c)) out.push({ kind: 'class', id: c, entryId: e.id });
  }
  return out;
}

export interface Clash { kind: Conflict['kind']; id: string; entryIds: [string, string] }
export interface TimetableState { ctx: SchoolContext; entries: Entry[] }

function allClashes({ ctx, entries }: TimetableState): Map<string, Clash> {
  const byDay = new Map<number, Array<{ entry: Entry; window: { start: number; end: number }; teachers: string[] }>>();
  for (const entry of entries) {
    const window = entryWindow(entry, ctx);
    if (!window) continue;
    const day = byDay.get(entry.day) ?? [];
    day.push({ entry, window, teachers: lessonTeachers(entry) });
    byDay.set(entry.day, day);
  }
  const out = new Map<string, Clash>();
  const add = (kind: Clash['kind'], id: string, a: Entry, b: Entry) => {
    const entryIds: Clash['entryIds'] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
    out.set([kind, id, ...entryIds].join('|'), { kind, id, entryIds });
  };
  for (const day of byDay.values()) {
    day.forEach((a, i) => {
      for (const b of day.slice(i + 1)) {
        if (!overlaps(a.window, b.window)) continue;
        for (const t of a.teachers) if (b.teachers.includes(t)) add('teacher', t, a.entry, b.entry);
        for (const c of new Set(a.entry.classIds)) if (b.entry.classIds.includes(c)) add('class', c, a.entry, b.entry);
      }
    });
  }
  return out;
}

/** Clashes in `after` that `before` did not have, each pair of lessons once. */
export function newClashes(before: TimetableState, after: TimetableState): Clash[] {
  const old = allClashes(before);
  return [...allClashes(after)].filter(([key]) => !old.has(key)).map(([, clash]) => clash);
}
