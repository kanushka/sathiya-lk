// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { moveCell, type DayIndex, type Entry, type EntryMove, type MoveCell, type PeriodTemplate, type SchoolContext } from '@sathiya/core';
import { useCallback, useMemo, useRef, useState } from 'react';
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
  move(moves: EntryMove[]): Promise<boolean>;
  /** Template whose rows the view shows. */
  display: PeriodTemplate;
  slots: Array<Slot & { inSlot: Entry[] }>;
  nameOf(e: Entry): string;
}): MoveMode {
  const { ctx, entries, move, display, slots, nameOf } = args;
  const { t } = useTranslation('timetable');
  const { t: tc } = useTranslation('common');
  const [from, setFrom] = useState<(Slot & { id: string }) | null>(null);
  const [done, setDone] = useState<{ message: string; undo?: EntryMove[] } | null>(null);
  // A newer action makes the result of an earlier request out of date.
  const latest = useRef(0);

  const entry = from ? entries.find((e) => e.id === from.id) : undefined;
  const source = useMemo(() => (from && entry ? { day: from.day, period: from.period, entry } : null), [from, entry]);

  const cells = useMemo(() => {
    const out = new Map<string, MoveCell>();
    if (!source) return out;
    for (const s of slots) {
      if (s.day === source.day && s.period === source.period) continue;
      out.set(`${s.day}-${s.period}`, moveCell({ ctx, entries, entry: source.entry, day: s.day, row: s.period, display, inSlot: s.inSlot }));
    }
    return out;
  }, [ctx, entries, source, slots, display]);

  const cellAt = useCallback((day: DayIndex, period: number) => cells.get(`${day}-${period}`) ?? null, [cells]);
  const openOn = (day: DayIndex) => [...cells].filter(([key, c]) => key.startsWith(`${day}-`) && (c.kind === 'move' || c.kind === 'swap')).length;
  const stop = useCallback(() => setFrom(null), []);
  const dismiss = useCallback(() => {
    latest.current++;
    setDone(null);
  }, []);

  async function run(moves: EntryMove[], result: { message: string; undo?: EntryMove[] }) {
    dismiss();
    const id = latest.current;
    if ((await move(moves)) && latest.current === id) setDone(result);
  }

  function start(e: Entry, slot: Slot) {
    dismiss();
    setFrom({ id: e.id, day: slot.day, period: slot.period });
  }

  async function drop(day: DayIndex, period: number) {
    const cell = cellAt(day, period);
    if (!source || !cell || (cell.kind !== 'move' && cell.kind !== 'swap')) return;
    const name = nameOf(source.entry);
    setFrom(null);
    const moves = cell.kind === 'move' ? [cell.move] : cell.moves;
    const undo = moves.map((m) => ({ entryId: m.entryId, ...m.from, from: { day: m.day, period: m.period } }));
    const other = moves[1] && entries.find((e) => e.id === moves[1]!.entryId);
    const message = other ? t('move.swapped', { a: name, b: nameOf(other) }) : t('move.moved', { lesson: name, day: tc(`days.long.${day}`), n: period });
    await run(moves, { message, undo });
  }

  const back = done?.undo;
  const undo = back ? () => run(back, { message: t('move.undone') }) : null;

  return { source, message: done?.message ?? '', undo, cellAt, openOn, start, stop, dismiss, drop };
}
