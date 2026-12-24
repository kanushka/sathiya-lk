// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { PinBar } from './PinBar';
import { PinLegend } from './pinOverlay';
import { MoveLegend } from './moveOverlay';
import type { MoveMode } from './useMoveMode';
import type { PinMode } from './usePinMode';

export function PinHeader({ pin, hint, readOnly, hideHint = false }: { pin: PinMode; hint: string; readOnly: boolean; hideHint?: boolean }) {
  if (pin.target && pin.progress) {
    return (
      <PinBar
        title={pin.names?.title ?? ''}
        {...(pin.names?.detail ? { detail: pin.names.detail } : {})}
        color={pin.names?.color ?? '#E9E9E9'}
        progress={pin.progress}
        fullNote={pin.fullNote}
        suggestedCount={pin.suggested.length}
        onSuggest={pin.suggest}
        onPinSuggested={() => void pin.pinSuggested()}
        onDone={pin.stop}
      />
    );
  }
  return readOnly || hideHint ? null : <p className="mb-3.5 rounded-lg border border-line bg-white px-3.5 py-2.5 text-[13px] text-ink-soft">{hint}</p>;
}

export interface PinSectionProps {
  pin: PinMode;
  teacher: string;
  teacherRows?: boolean;
  className?: string;
  children: ReactNode;
  footer?: ReactNode;
  move?: MoveMode;
}

export function PinSection({ pin, teacher, teacherRows, className, children, footer, move }: PinSectionProps) {
  const { t } = useTranslation('timetable');
  const target = pin.target;
  const classes = pin.names?.classes ?? '';
  return (
    <section
      data-pin-mode={target ? 'true' : undefined}
      className={cx('min-w-0 overflow-x-auto rounded-[14px] border border-line bg-white p-2 md:p-4', className, (target || move?.source) && 'outline outline-2 outline-offset-2 outline-brand')}
    >
      {target && (
        <PinLegend
          teacher={teacher}
          {...(teacherRows ? { teacherRows: { classes, base: pin.names?.base ?? '' } } : {})}
          {...(target.groupKey === undefined ? {} : { group: { count: new Set(target.lessons.map((l) => l.teacherId)).size, classes } })}
        />
      )}
      {move?.source && <MoveLegend />}
      {children}
      <div className="flex items-center gap-2.5">
        <p role="status" className="mx-1 mb-0 mt-3 min-h-[1px] flex-1 text-[13px] font-semibold text-success empty:mt-0 md:flex-none">
          {move?.source ? '' : move?.message || pin.message}
        </p>
        {move?.undo && (
          <Button size="sm" className="mt-3 max-md:h-11 max-md:px-5" onClick={() => void move.undo?.()}>
            {t('move.undo')}
          </Button>
        )}
      </div>
      {footer}
    </section>
  );
}

export function PinSpacer({ active }: { active: boolean }) {
  return active ? <div aria-hidden="true" className="h-[calc(9rem+env(safe-area-inset-bottom))] md:hidden" /> : null;
}
