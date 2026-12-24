// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { activityName, type DayIndex, type Lang, type TemplateRow } from '@sathiya/core';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMaybeLang } from '../../app/LangProvider';
import { isComposing } from '../../ui/composing';
import { cx } from '../../ui/cx';
import { PHONE_QUERY, useMediaQuery } from '../../ui/PhoneNotice';
import { CellBody, type CellView } from './Cell';

export type { CellView } from './Cell';

export interface Slot {
  day: DayIndex;
  period: number;
}

export interface GridOverlay {
  label: string;
  className: string;
  content: ReactNode;
  disabled?: boolean;
  title?: string;
}

export interface TimetableGridProps {
  rows: Record<DayIndex, TemplateRow[]>;
  cellsFor(day: DayIndex, period: number): CellView | CellView[] | null;
  selected?: Slot;
  onSelect(day: DayIndex, period: number): void;
  onActivate?(day: DayIndex, period: number): void;
  onClear?(day: DayIndex, period: number): void;
  readOnly?: boolean;
  headerExtra?(day: DayIndex): ReactNode;
  overlay?(day: DayIndex, period: number): GridOverlay | null;
}

const DAYS: DayIndex[] = [0, 1, 2, 3, 4];

type DayBand = { start: string; end: string; name: string };
type RefRow = { kind: 'interval'; shared: boolean; days: Array<DayBand | null> } | { kind: 'period'; n: number };

function periodTimes(rows: TemplateRow[]): Map<number, { start: string; end: string }> {
  const map = new Map<number, { start: string; end: string }>();
  let n = 0;
  for (const r of rows) if (r.type === 'period') map.set(++n, { start: r.start, end: r.end });
  return map;
}

function gapRow(rows: TemplateRow[], periodsBefore: number, k: number): TemplateRow | undefined {
  let n = 0;
  let seen = 0;
  for (const r of rows) {
    if (r.type === 'period') {
      n++;
      continue;
    }
    if (n === periodsBefore && seen++ === k) return r;
  }
  return undefined;
}

const DESKTOP_COLUMNS = '92px repeat(5,minmax(107px,1fr))';
const PHONE_COLUMNS = '52px repeat(5, calc((100% - 52px - 18px) / 3))';
const sticky = 'sticky left-0 z-10 bg-white';

export function TimetableGrid({ rows, cellsFor, selected, onSelect, onActivate, onClear, readOnly, headerExtra, overlay }: TimetableGridProps) {
  const { t } = useTranslation('timetable');
  const { t: tc } = useTranslation('common');
  const isPhone = useMediaQuery(PHONE_QUERY);
  const lang: Lang = useMaybeLang()?.lang ?? 'en';
  const root = useRef<HTMLDivElement>(null);

  const periodCount = (d: DayIndex) => rows[d].filter((r) => r.type === 'period').length;
  const refDay = DAYS.reduce(
    (best, d) => (periodCount(d) > periodCount(best) || (periodCount(d) === periodCount(best) && rows[d].length > rows[best].length) ? d : best),
    0 as DayIndex,
  );
  const times = Object.fromEntries(DAYS.map((d) => [d, periodTimes(rows[d])])) as Record<DayIndex, ReturnType<typeof periodTimes>>;
  let n = 0;
  let gap = 0;
  const refRows: RefRow[] = rows[refDay].map((r) => {
    if (r.type === 'period') {
      gap = 0;
      return { kind: 'period', n: ++n };
    }
    const at = DAYS.map((d) => gapRow(rows[d], n, gap));
    gap++;
    const days = at.map((x) => (x ? { start: x.start, end: x.end, name: activityName(x, lang) } : null));
    const shared = at.every((x) => x?.type === r.type && x.nameEn === r.nameEn && x.nameSi === r.nameSi && x.start === r.start && x.end === r.end);
    return { kind: 'interval', shared, days };
  });
  const periodRows = refRows.filter((r): r is Extract<RefRow, { kind: 'period' }> => r.kind === 'period');

  const exists = (day: DayIndex, period: number) => times[day].has(period);
  const tabSlot: Slot | undefined =
    selected && exists(selected.day, selected.period)
      ? selected
      : DAYS.flatMap((d) => periodRows.map((r) => ({ day: d, period: r.n }))).find((s) => exists(s.day, s.period));

  function focusSlot(day: DayIndex, period: number) {
    root.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"][data-period="${period}"]`)?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, day: DayIndex, period: number) {
    let next: Slot | null = null;
    if (e.key === 'ArrowRight') next = { day: (day + 1) as DayIndex, period };
    else if (e.key === 'ArrowLeft') next = { day: (day - 1) as DayIndex, period };
    else if (e.key === 'ArrowDown') next = { day, period: period + 1 };
    else if (e.key === 'ArrowUp') next = { day, period: period - 1 };
    if (next) {
      e.preventDefault();
      if (next.day >= 0 && next.day <= 4 && exists(next.day, next.period)) {
        onSelect(next.day, next.period);
        focusSlot(next.day, next.period);
      }
      return;
    }
    if (readOnly || overlay?.(day, period)?.disabled) return;
    if (e.key === 'Enter' && onActivate && !isComposing(e)) {
      e.preventDefault();
      onActivate(day, period);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onClear) {
      e.preventDefault();
      onClear(day, period);
    }
  }

  function onClick(day: DayIndex, period: number) {
    onSelect(day, period);
    if (!readOnly && !overlay?.(day, period)?.disabled) onActivate?.(day, period);
  }

  return (
    <div
      ref={root}
      role="group"
      aria-label={t('grid.label')}
      className={cx('overflow-x-auto', isPhone ? 'snap-x snap-mandatory scroll-pl-[58px]' : '-m-1 p-1')}
    >
      <div className={cx('grid gap-1.5', !isPhone && 'min-w-[660px]')} style={{ gridTemplateColumns: isPhone ? PHONE_COLUMNS : DESKTOP_COLUMNS }}>
        <span className={cx(isPhone && sticky)} />
        {DAYS.map((d) => (
          <div key={d} className={cx('flex flex-col items-center py-1.5', isPhone && 'snap-start')}>
            <b className="text-[13px] text-ink-muted">{tc(`days.short.${d}`)}</b>
            {headerExtra?.(d)}
          </div>
        ))}
        {refRows.map((r, i) => {
          if (r.kind === 'interval') {
            const bandClass = 'flex items-center gap-2.5 rounded-lg bg-warning-soft px-2.5 py-1 text-xs font-bold text-warning';
            const bandText = (b: DayBand) =>
              b.name ? (
                <>
                  <span>{b.name}</span>
                  <span className="font-normal">{`${b.start}–${b.end}`}</span>
                </>
              ) : (
                t('grid.interval', { time: `${b.start}–${b.end}` })
              );
            if (r.shared) {
              return (
                <div key={`i${i}`} className={bandClass} style={{ gridColumn: '1 / -1' }}>
                  <span className={cx('flex gap-2.5', isPhone && 'sticky left-2.5')}>{bandText(r.days[0]!)}</span>
                </div>
              );
            }
            return [
              <span key={`il${i}`} className={cx(isPhone && sticky)} />,
              ...DAYS.map((d) => {
                const b = r.days[d];
                return b ? (
                  <div key={`i${i}-${d}`} className={cx(bandClass, 'flex-wrap justify-center')}>
                    {bandText(b)}
                  </div>
                ) : (
                  <span key={`i${i}-${d}`} />
                );
              }),
            ];
          }
          const refTime = times[refDay].get(r.n);
          return [
            <div key={`l${i}`} className={cx('flex flex-col justify-center pl-1', isPhone && sticky)}>
              <b className="text-sm">{tc('periods.periodN', { n: r.n })}</b>
              <span className="text-[11px] text-ink-muted">{refTime ? (isPhone ? refTime.start : `${refTime.start}–${refTime.end}`) : ''}</span>
            </div>,
            ...DAYS.map((d) => {
              const time = times[d].get(r.n);
              if (!time) return <span key={`${i}-${d}`} />;
              const raw = cellsFor(d, r.n);
              const cells = raw === null ? [] : Array.isArray(raw) ? raw : [raw];
              const on = selected?.day === d && selected.period === r.n;
              const ov = overlay?.(d, r.n) ?? null;
              const label = {
                day: tc(`days.long.${d}`),
                n: r.n,
                time: `${time.start}–${time.end}`,
                title: cells.map((c) => `${c.title} ${c.sub}`).join(', '),
              };
              return (
                <button
                  key={`${i}-${d}`}
                  type="button"
                  data-day={d}
                  data-period={r.n}
                  tabIndex={tabSlot && tabSlot.day === d && tabSlot.period === r.n ? 0 : -1}
                  aria-pressed={on}
                  aria-disabled={ov?.disabled || undefined}
                  title={ov?.title}
                  aria-label={ov ? ov.label : cells.length ? t('grid.cell', label) : t(readOnly ? 'grid.cellEmpty' : 'grid.cellAdd', label)}
                  onClick={() => onClick(d, r.n)}
                  onKeyDown={(e) => onKeyDown(e, d, r.n)}
                  className={cx(
                    'box-border flex min-h-[58px] min-w-0 flex-col justify-center rounded-lg border p-1 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand',
                    ov
                      ? ov.className
                      : cells.length === 0
                        ? 'border-[1.5px] border-dashed border-line-strong bg-white text-ink-muted px-2.5 items-center'
                        : 'border-transparent text-ink',
                    on && 'shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--brand)]',
                    readOnly || ov?.disabled ? 'cursor-default' : 'cursor-pointer',
                  )}
                >
                  {ov ? ov.content : <CellBody cells={cells} readOnly={readOnly} />}
                </button>
              );
            }),
          ];
        })}
      </div>
    </div>
  );
}
