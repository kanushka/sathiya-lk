// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { useTranslation } from 'react-i18next';
import { useSchool } from '../../app/SchoolProvider';
import { useReadOnly } from '../../ui/AdminLayout';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { LinkButton } from '../../ui/LinkButton';
import { PageHeader } from '../../ui/PageHeader';
import { useAdminBase } from './paths';

export function NoYear({ title }: { title: string }) {
  const { t } = useTranslation('timetable');
  const readOnly = useReadOnly();
  const base = useAdminBase();
  const { error } = useSchool();
  if (error) {
    return (
      <>
        <PageHeader title={title} />
        <EmptyState
          icon="calendar"
          title={t('noYear.loadError')}
          action={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              {t('noYear.tryAgain')}
            </Button>
          }
        />
      </>
    );
  }
  const action = readOnly ? undefined : (
    <LinkButton variant="primary" to={base}>
      {t('noYear.action')}
    </LinkButton>
  );
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon="calendar" title={t('noYear.title')} body={t('noYear.body')} action={action} />
    </>
  );
}
