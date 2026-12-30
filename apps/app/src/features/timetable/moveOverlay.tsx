// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { teacherDisplayName, type BusyDetail, type DayIndex, type Entry, type Lang, type MoveLimit, type SchoolContext } from '@sathiya/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/Icon';
import { CellBody, type CellView } from './Cell';
import { busyLabel, classNames } from './conflictLabel';
import { busyCell, freeCell, Swatch, warnCell } from './pinOverlay';
import type { GridOverlay } from './TimetableGrid';
import type { MoveMode } from './useMoveMode';

const swapCell = 'border-[1.5px] border-solid bg-white text-ink';

function whoIsBusy(b: BusyDetail, blocked: Entry | undefined, ctx: SchoolContext, lang: Lang): string {
  if (b.kind === 'class') return classNames(ctx, b.classIds.filter((c) => blocked?.classIds.includes(c)));
  const teacher = ctx.teachers.find((x) => x.id === b.teacherId);
  return teacher ? teacherDisplayName(teacher, lang) : '';
}

function Blocked({ title, note, more }: { title: string; note: string; more?: string | undefined }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-[13px] font-bold [overflow-wrap:anywhere]">{title}</span>
      <span className="text-[11px] [overflow-wrap:anywhere]">{note}</span>
      {more && <span className="text-[11px] font-semibold">{more}</span>}
    </span>
  );
}

export interface MoveOverlayInput {
  move: MoveMode;
  day: DayIndex;
  n: number;
  time: string;
  inSlot: Entry[];
  ctx: SchoolContext;
  lang: Lang;
  t: TFunction;
  tc: TFunction;
  nameOf(e: Entry): string;
  entryView(e: Entry): CellView;
}

export function moveOverlayCell(a: MoveOverlayInput): GridOverlay | null {
  const { move, day, n, time, inSlot, ctx, lang, t, tc, nameOf, entryView } = a;
  const { source } = move;
  if (!source) return null;
  const where = { day: tc(`days.long.${day}`), n, time };
  const lesson = nameOf(source.entry);
  const views = inSlot.map(entryView);
  const title = views.map((v) => `${v.title} ${v.sub}`).join(', ');
  if (source.day === day && source.period === n) {
    return {
      label: t('move.cellFrom', { ...where, title }),
      className: 'border-transparent text-ink ring-2 ring-brand ring-offset-2',
      content: <CellBody cells={[{ ...entryView(source.entry), sub: t('move.fromHere') }]} />,
      disabled: true,
    };
  }
  const c = move.cellAt(day, n);
  if (!c) return null;
  const limitText = (l: MoveLimit) => t('pin.limit', { load: l.load, max: l.max });
  const blocked = (note: string, more?: string): GridOverlay => ({
    label: t('move.cellBlocked', { ...where, title: title || t('pin.busy'), reason: note }),
    title: note,
    className: busyCell,
    content: <Blocked title={views[0]?.title ?? t('pin.busy')} note={note} more={more} />,
    disabled: true,
  });

  if (c.kind === 'none') {
    const cls = classNames(ctx, c.classIds);
    return blocked(c.returning ? t('move.noPeriodAt', { class: cls, day: tc(`days.short.${source.day}`), n: source.period }) : t('pin.noPeriod', { class: cls }));
  }
  if (c.kind === 'same') return blocked(t('move.same'));
  if (c.kind === 'shared') return blocked(c.classIds.length ? t('move.shared', { classes: classNames(ctx, c.classIds) }) : t('move.group'));
  if (c.kind === 'busy') {
    const first = c.blockers[0];
    const more = c.blockers.length > 1 ? t('pin.moreBlockers', { count: c.blockers.length - 1 }) : undefined;
    if (!first) return blocked(t('pin.busy'));
    if (inSlot.length !== 1) return blocked(busyLabel(t, first, ctx, lang), more);
    const who = whoIsBusy(first, c.returning ? inSlot[0] : source.entry, ctx, lang);
    return blocked(c.returning ? t('move.busyAt', { who, day: tc(`days.short.${source.day}`), n: source.period }) : t('move.busy', { who }), more);
  }
  if (c.kind === 'swap') {
    const limit = c.limit && limitText(c.limit);
    const label = t('move.cellSwap', { ...where, title, lesson });
    return {
      label: limit ? `${label}, ${limit}` : label,
      className: `${swapCell} ${limit ? 'border-fill-warning-strong' : 'border-fill-success'}`,
      content: (
        <span className="flex flex-col gap-1">
          <CellBody cells={views} />
          <span className={`flex flex-wrap items-center gap-1 px-1.5 text-[11px] font-bold ${limit ? 'text-warning' : 'text-success'}`}>
            <Icon name="swap" size={12} strokeWidth={2} />
            {t('move.swap')}
            {limit && <span className="font-semibold">{limit}</span>}
          </span>
        </span>
      ),
    };
  }
  const note = c.limit
    ? limitText(c.limit)
    : c.subjectThatDay
      ? t('pin.subjectDay', { subject: lesson, day: tc(`days.short.${day}`) })
      : null;
  const label = t('move.cellMove', { ...where, lesson });
  return {
    label: note ? `${label}, ${note}` : label,
    className: note ? warnCell : freeCell,
    content: (
      <span className="flex flex-col items-center gap-0.5">
        <Icon name="arrowRight" size={18} strokeWidth={2} />
        <span className="text-[11px] font-semibold">{note ?? t('move.here')}</span>
      </span>
    ),
  };
}

export function MoveLegend() {
  const { t } = useTranslation('timetable');
  return (
    <div role="group" aria-label={t('move.legendLabel')} className="mb-3 ml-1 flex flex-wrap gap-3.5">
      <Swatch className="border-[1.5px] border-dashed border-fill-success bg-success-soft/50">{t('move.legendFree')}</Swatch>
      <Swatch className="border-[1.5px] border-fill-success bg-white">{t('move.legendSwap')}</Swatch>
      <Swatch className="border-[1.5px] border-dashed border-fill-warning-strong bg-warning-soft">{t('move.legendWarn')}</Swatch>
      <Swatch className="bg-[repeating-linear-gradient(135deg,theme(colors.surface.3)_0_4px,theme(colors.line.DEFAULT)_4px_8px)]">{t('move.legendBlocked')}</Swatch>
    </div>
  );
}

