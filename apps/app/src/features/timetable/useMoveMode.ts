// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { moveCell, type DayIndex, type Entry, type EntryDraft, type EntryMove, type MoveCell, type SchoolContext } from '@sathiya/core';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Slot } from './TimetableGrid';

export interface MoveMode {
  source: (Slot & { entry: Entry }) | null;
  message: string;
  undo: (() => Promise<void>) | null;
  cellAt(day: DayIndex, period: number): MoveCell | null;
  openOn(day: DayIndex): number;
  start(entry: Entry, slot: Slot): void;
  stop(): void;
  dismiss(): void;
  drop(day: DayIndex, period: number): Promise<void>;
}

export function useMoveMode(args: {
  ctx: SchoolContext;
  entries: Entry[];
  save(d: EntryDraft): Promise<boolean>;
  swap(moves: [EntryMove, EntryMove]): Promise<boolean>;
  /** Slots of the view: each row's clock time and the lessons shown in it. */
  slots: Array<Slot & { window: { start: number; end: number }; inSlot: Entry[] }>;
  nameOf(e: Entry): string;
}): MoveMode {
  const { ctx, entries, save, swap, slots, nameOf } = args;
  const { t } = useTranslation('timetable');
  const { t: tc } = useTranslation('common');
  const [from, setFrom] = useState<(Slot & { id: string }) | null>(null);
  const [done, setDone] = useState<{ message: string; undo?: () => Promise<boolean> } | null>(null);

  const entry = from ? entries.find((e) => e.id === from.id) : undefined;
  const source = useMemo(() => (from && entry ? { day: from.day, period: from.period, entry } : null), [from, entry]);

  const cells = useMemo(() => {
    const out = new Map<string, MoveCell>();
    if (!source) return out;
    for (const s of slots) {
      if (s.day === source.day && s.period === source.period) continue;
      out.set(`${s.day}-${s.period}`, moveCell({ ctx, entries, entry: source.entry, day: s.day, window: s.window, inSlot: s.inSlot }));
    }
    return out;
  }, [ctx, entries, source, slots]);

  const cellAt = useCallback((day: DayIndex, period: number) => cells.get(`${day}-${period}`) ?? null, [cells]);
  const openOn = (day: DayIndex) => [...cells].filter(([key, c]) => key.startsWith(`${day}-`) && (c.kind === 'move' || c.kind === 'swap')).length;
  const stop = useCallback(() => setFrom(null), []);
  const dismiss = useCallback(() => setDone(null), []);

  function start(e: Entry, slot: Slot) {
    setDone(null);
    setFrom({ id: e.id, day: slot.day, period: slot.period });
  }

  async function drop(day: DayIndex, period: number) {
    const cell = cellAt(day, period);
    if (!source || !cell || (cell.kind !== 'move' && cell.kind !== 'swap')) return;
    const { teacherIds: _ids, ...before } = source.entry;
    const name = nameOf(source.entry);
    setFrom(null);
    if (cell.kind === 'move') {
      if (!(await save({ ...before, day: cell.move.day, period: cell.move.period }))) return;
      setDone({ message: t('move.moved', { lesson: name, day: tc(`days.long.${day}`), n: period }), undo: () => save(before) });
      return;
    }
    const other = entries.find((e) => e.id === cell.moves[1].entryId)!;
    const back: [EntryMove, EntryMove] = [
      { entryId: before.id, day: before.day, period: before.period },
      { entryId: other.id, day: other.day, period: other.period },
    ];
    if (!(await swap(cell.moves))) return;
    setDone({ message: t('move.swapped', { a: name, b: nameOf(other) }), undo: () => swap(back) });
  }

  const revert = done?.undo;
  const undo = revert
    ? async () => {
        setDone(null);
        if (await revert()) setDone({ message: t('move.undone') });
      }
    : null;

  return { source, message: done?.message ?? '', undo, cellAt, openOn, start, stop, dismiss, drop };
}
