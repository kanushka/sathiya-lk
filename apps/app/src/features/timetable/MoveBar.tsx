// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';

export function MoveBar({ title, detail, color, onCancel }: { title: string; detail: string; color: string; onCancel(): void }) {
  const { t } = useTranslation('timetable');
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 bg-brand px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 text-on-brand shadow-[0_14px_30px_-18px_rgba(20,33,61,.6)] md:sticky md:inset-x-auto md:bottom-auto md:top-0 md:z-20 md:mb-3.5 md:gap-3.5 md:rounded-[14px] md:py-3"
    >
      <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-sm border border-on-brand/40" style={{ background: color }} />
      <div className="min-w-0 flex-1">
        <p id={titleId} className="m-0 flex items-center gap-1.5 text-xs font-semibold">
          <Icon name="arrowRight" size={13} strokeWidth={2} />
          {t('move.title')}
        </p>
        <p className="m-0 mt-0.5 truncate text-base font-bold md:whitespace-normal">{title}</p>
        <p role="status" className="m-0 mt-0.5 text-xs text-on-brand/80">
          {detail} <span className="max-md:sr-only">{t('move.choose')}</span>
        </p>
      </div>
      <Button variant="onBrand" onClick={onCancel} className="shrink-0">
        <Icon name="close" size={16} strokeWidth={2} />
        {t('move.cancel')}
      </Button>
    </section>
  );
}
