// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { analyticsEnabled, reopenConsent, setConsent, takeConsentOpener, useConsentPrompt, type Consent } from '../lib/analytics';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

export function ConsentBanner() {
  const { t } = useTranslation('shell');
  const open = useConsentPrompt();
  const allowRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const { reopened, opener } = takeConsentOpener();
    openerRef.current = opener;
    if (reopened) allowRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const choose = (choice: Consent) => {
    const back = openerRef.current;
    openerRef.current = null;
    setConsent(choice);
    back?.focus({ preventScroll: true });
  };

  return (
    <div role="region" aria-label={t('consent.label')} className="fixed inset-x-0 bottom-0 z-40">
      <Alert
        tone="info"
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-none border-x-0 border-b-0 px-4 py-3 font-medium shadow-lg"
      >
        <p className="m-0 max-w-[640px]">{t('consent.text')}</p>
        <div className="flex gap-2">
          <Button ref={allowRef} variant="primary" size="sm" onClick={() => choose('granted')}>
            {t('consent.allow')}
          </Button>
          <Button size="sm" onClick={() => choose('denied')}>
            {t('consent.deny')}
          </Button>
        </div>
      </Alert>
    </div>
  );
}

export function AnalyticsSettingsLink({
  className,
  compact = false,
  iconSize = compact ? 20 : 18,
  onOpen,
}: {
  className?: string;
  compact?: boolean;
  iconSize?: number;
  onOpen?: () => void;
}) {
  const { t } = useTranslation('shell');
  if (!analyticsEnabled()) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        onOpen?.();
        reopenConsent(onOpen ? undefined : e.currentTarget);
      }}
      aria-label={compact ? t('consent.settings') : undefined}
      title={compact ? t('consent.settings') : undefined}
      className={className}
    >
      <Icon name="chart" size={iconSize} />
      {!compact && t('consent.settings')}
    </button>
  );
}
