// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { Subject } from '@sathiya/core';
import { useEffect, useRef, useState } from 'react';
import { Chip } from '../../ui/Chip';

const SLOTS = 30;
const TICK_MS = 140;
const SHUFFLE_EVERY = 5;
const LEAVE_TICKS = 3;
const FALLBACK_COLOR = '#E9E9E9';

type Slot = { key: number; subject: number; leaving: number } | null;
type ChipSubject = Pick<Subject, 'short' | 'color'>;

// The solver only reports the best unplaced count, so fill is relative to the first count it reports.
export function placedShare(best: number | undefined, first: number | undefined): number {
  if (best === undefined || first === undefined) return 0;
  if (first === 0) return 1;
  return 0.4 + 0.6 * (1 - Math.min(best, first) / first);
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];

function step(prev: Slot[], tick: number, want: number, subjectCount: number, nextKey: () => number): Slot[] {
  const next = prev.map((s) => (s && s.leaving > 0 ? (s.leaving === 1 ? null : { ...s, leaving: s.leaving - 1 }) : s));
  const settled = () => next.flatMap((s, i) => (s && s.leaving === 0 ? [i] : []));
  if (tick % SHUFFLE_EVERY === 0 && settled().length > 4) {
    for (let n = 0; n < 2; n++) {
      const i = pick(settled());
      if (i !== undefined) next[i] = { ...next[i]!, leaving: LEAVE_TICKS };
    }
  }
  if (settled().length < want) {
    const i = pick(next.flatMap((s, j) => (s ? [] : [j])));
    if (i !== undefined) next[i] = { key: nextKey(), subject: Math.floor(Math.random() * subjectCount), leaving: 0 };
  }
  return next;
}

export function SolvingChips({ subjects, best }: { subjects: Subject[]; best: number | undefined }) {
  const [reduced] = useState(prefersReducedMotion);
  const first = useRef<number | undefined>(undefined);
  if (best !== undefined && first.current === undefined) first.current = best;
  const want = Math.round(SLOTS * placedShare(best, first.current));
  const wantRef = useRef(want);
  wantRef.current = want;

  const palette: ChipSubject[] = subjects.length > 0 ? subjects : [{ short: '', color: FALLBACK_COLOR }];
  const [slots, setSlots] = useState<Slot[]>(() => Array<Slot>(SLOTS).fill(null));

  useEffect(() => {
    if (reduced) return;
    let tick = 0;
    let key = 0;
    const id = setInterval(() => {
      tick++;
      setSlots((prev) => step(prev, tick, wantRef.current, palette.length, () => ++key));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [reduced, palette.length]);

  const shown: Slot[] = reduced ? Array.from({ length: SLOTS }, (_, i) => (i < want ? { key: i, subject: i, leaving: 0 } : null)) : slots;

  return (
    <div aria-hidden="true" data-testid="solving-chips" className="mt-3 grid grid-cols-5 gap-1">
      {shown.map((s, i) => {
        const subject = s ? palette[s.subject % palette.length]! : undefined;
        return (
          <div key={i} className="relative h-[26px] rounded-md border border-dashed border-line-strong">
            {s && subject && (
              <Chip key={s.key} color={subject.color || FALLBACK_COLOR} className={`absolute -inset-px justify-center overflow-hidden whitespace-nowrap ${s.leaving > 0 ? 'autofill-chip-out' : 'autofill-chip-in'}`}>
                {subject.short}
              </Chip>
            )}
          </div>
        );
      })}
    </div>
  );
}
