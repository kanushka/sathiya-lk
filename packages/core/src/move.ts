// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { busyDetail, teacherDayLoad, type BusyDetail } from './availability';
import { entryWindow, findConflicts } from './clash';
import { findClass, templateOf } from './lookup';
import { bestOverlapPeriod, periodsFor, windowOf } from './time';
import type { DayIndex, Entry, PeriodTemplate, SchoolContext } from './types';

type Place = Pick<Entry, 'day' | 'period'>;
/** `from` is where the lesson was when the move was chosen; the server refuses the move if it is elsewhere by then. */
export interface EntryMove extends Place { entryId: string; from: Place }
export interface MoveLimit { teacherId: string; load: number; max: number }
export type MoveCell =
  /** `returning` is set when the lesson already in the slot is the one with no period to go to. */
  | { kind: 'none'; classIds: string[]; returning: boolean }
  | { kind: 'move'; move: EntryMove; limit?: MoveLimit; subjectThatDay: boolean }
  | { kind: 'swap'; moves: [EntryMove, EntryMove]; limit?: MoveLimit }
  | { kind: 'same' }
  | { kind: 'shared'; classIds: string[] }
  /** `returning` is set when the lesson already in the slot is the one that cannot go to the other period. */
  | { kind: 'busy'; blockers: BusyDetail[]; returning: boolean };

export const isShared = (e: Entry): boolean => e.groupKey !== undefined || e.classIds.length > 1;

export function applyMoves(entries: Entry[], moves: EntryMove[]): Entry[] {
  const to = new Map(moves.map((m) => [m.entryId, m]));
  return entries.map((e) => {
    const m = to.get(e.id);
    return m ? { ...e, day: m.day, period: m.period } : e;
  });
}

const moveTo = (e: Entry, day: DayIndex, period: number): EntryMove => ({ entryId: e.id, day, period, from: { day: e.day, period: e.period } });

/** The period of the lesson's own class that the view shows in `row`, closest to `near` when several do. */
function periodIn(e: Entry, day: DayIndex, row: number, near: { start: number; end: number }, display: PeriodTemplate, ctx: SchoolContext): number | null {
  const cls = findClass(ctx, e.classIds[0] ?? '');
  const template = cls && templateOf(ctx, cls);
  if (!template) return null;
  let best: number | null = null;
  let bestOverlap = -Infinity;
  for (const { period } of periodsFor(template, day)) {
    const w = windowOf(template, day, period)!;
    if (bestOverlapPeriod(display, day, w) !== row) continue;
    const overlap = Math.min(near.end, w.end) - Math.max(near.start, w.start);
    if (overlap > bestOverlap) {
      best = period;
      bestOverlap = overlap;
    }
  }
  return best;
}

function blockersOf(moved: Entry, others: Entry[], ctx: SchoolContext): BusyDetail[] {
  const byId = new Map(others.map((e) => [e.id, e]));
  return findConflicts(moved, others, ctx).map((c) => busyDetail(byId.get(c.entryId)!, c.kind, c.id));
}

function limitAfter(entries: Entry[], after: Entry[], moves: EntryMove[], ctx: SchoolContext): MoveLimit | undefined {
  for (const m of moves) {
    const e = entries.find((x) => x.id === m.entryId)!;
    for (const teacherId of e.teacherIds) {
      const max = ctx.teachers.find((t) => t.id === teacherId)?.maxPerDay;
      if (max === undefined) continue;
      const load = teacherDayLoad(teacherId, m.day, entries, ctx);
      const next = teacherDayLoad(teacherId, m.day, after, ctx);
      if (next > max && next > load) return { teacherId, load, max };
    }
  }
  return undefined;
}

const sameTopic = (a: Entry, b: Entry): boolean =>
  a.groupKey !== undefined || b.groupKey !== undefined ? a.groupKey === b.groupKey : a.lessons[0]?.subjectId === b.lessons[0]?.subjectId;

/** What happens when `entry` is dropped on `row` of the view's `display` template, where `inSlot` lists the lessons shown there. */
export function moveCell(args: { ctx: SchoolContext; entries: Entry[]; entry: Entry; day: DayIndex; row: number; display: PeriodTemplate; inSlot: Entry[] }): MoveCell {
  const { ctx, entries, entry, day, row, display, inSlot } = args;
  const other = inSlot[0];
  const window = windowOf(display, day, row);
  const noPeriod = (e: Entry): MoveCell => ({ kind: 'none', classIds: e.classIds, returning: e !== entry });
  if (!window) return noPeriod(entry);
  if (inSlot.length > 1) return { kind: 'busy', blockers: inSlot.flatMap((e) => blockersOf({ ...entry, day, period: periodIn(entry, day, row, window, display, ctx) ?? 0 }, [e], ctx)), returning: false };

  if (!other) {
    const period = periodIn(entry, day, row, window, display, ctx);
    if (period === null) return noPeriod(entry);
    const move = moveTo(entry, day, period);
    const rest = entries.filter((e) => e.id !== entry.id);
    const blockers = blockersOf({ ...entry, day, period }, rest, ctx);
    if (blockers.length) return { kind: 'busy', blockers, returning: false };
    const limit = limitAfter(entries, applyMoves(entries, [move]), [move], ctx);
    const subjectThatDay = day !== entry.day && rest.some((e) => e.day === day && sameTopic(e, entry) && e.classIds.some((c) => entry.classIds.includes(c)));
    return { kind: 'move', move, subjectThatDay, ...(limit ? { limit } : {}) };
  }

  if (!isShared(entry) && !isShared(other)) {
    const [a, b] = [entry.lessons[0], other.lessons[0]];
    if (entry.classIds[0] === other.classIds[0] && a?.subjectId === b?.subjectId && a?.teacherId === b?.teacherId) return { kind: 'same' };
  } else {
    const shared = isShared(other) ? other : entry;
    const base = shared === other ? entry : other;
    return { kind: 'shared', classIds: shared.classIds.filter((c) => !base.classIds.includes(c)) };
  }

  const there = entryWindow(other, ctx);
  const here = entryWindow(entry, ctx);
  const homeRow = here && bestOverlapPeriod(display, entry.day, here);
  const goTo = periodIn(entry, day, row, there ?? window, display, ctx);
  if (goTo === null) return noPeriod(entry);
  const comeTo = here && homeRow !== null ? periodIn(other, entry.day, homeRow, here, display, ctx) : null;
  if (comeTo === null) return noPeriod(other);
  const moves: [EntryMove, EntryMove] = [moveTo(entry, day, goTo), moveTo(other, entry.day, comeTo)];
  const after = applyMoves(entries, moves);
  const blocked = (id: string) => blockersOf(after.find((e) => e.id === id)!, after.filter((e) => e.id !== id), ctx);
  const going = blocked(entry.id);
  if (going.length) return { kind: 'busy', blockers: going, returning: false };
  const coming = blocked(other.id);
  if (coming.length) return { kind: 'busy', blockers: coming, returning: true };
  const limit = limitAfter(entries, after, moves, ctx);
  return { kind: 'swap', moves, ...(limit ? { limit } : {}) };
}
