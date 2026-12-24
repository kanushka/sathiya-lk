// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { useTranslation } from 'react-i18next';
import { cx } from '../../ui/cx';

export function SavingNote({ on, className }: { on: boolean; className?: string }) {
  const { t } = useTranslation('common');
  return (
    <span aria-live="polite" className={cx('text-[13px] font-semibold text-ink-muted', className)}>
      {on ? t('busy.saving') : ''}
    </span>
  );
}
