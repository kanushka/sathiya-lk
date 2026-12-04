// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { formatAmount, formatAmountPair, pickName, type Lang, type SubjectClassUse } from '@sathiya/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useAdminBase } from '../timetable/paths';

export interface SubjectClassesModalProps {
  name: string;
  uses: SubjectClassUse[];
  activities: number;
  onClose: () => void;
}

export function SubjectClassesModal({ name, uses, activities, onClose }: SubjectClassesModalProps) {
  const { t, i18n } = useTranslation('subjects');
  const lang = i18n.language as Lang;
  const base = useAdminBase();

  const groups: { grade: number | null; rows: SubjectClassUse[] }[] = [];
  for (const u of uses) {
    const g = groups.find((x) => x.grade === u.gradeNumber);
    if (g) g.rows.push(u);
    else groups.push({ grade: u.gradeNumber, rows: [u] });
  }

  const amount = (u: SubjectClassUse) => (u.unit === 'minutes' ? formatAmount(u.needed, 'minutes', lang) : t('classes.periods', { count: u.needed }));
  const source = (u: SubjectClassUse) =>
    u.source === 'timetable'
      ? t('classes.src.timetable')
      : u.group
        ? t('classes.src.group', { group: pickName(u.group, lang), amount: amount(u) })
        : t(`classes.src.${u.source}`, { amount: amount(u) });
  const status = (u: SubjectClassUse) => {
    if (u.source === 'timetable') return <Badge>{t('page.slots', { count: u.placed })}</Badge>;
    if (u.placed === 0) return <Badge>{t('classes.unplaced')}</Badge>;
    return (
      <Badge tone={u.placed < u.needed ? 'warning' : 'success'}>
        {t('classes.placed', { pair: formatAmountPair(u.placed, u.needed, u.unit, lang) })}
      </Badge>
    );
  };

  const summary =
    uses.length > 0
      ? t('classes.summary', { classes: t('classes.classCount', { count: uses.length }), grades: t('classes.gradeCount', { count: groups.length }) })
      : t('classes.empty');

  return (
    <Modal open width={640} title={name} subtitle={summary} onClose={onClose} footer={<Button onClick={onClose}>{t('classes.close')}</Button>}>
      <div className="flex flex-col gap-3.5">
        {groups.map((g) => (
          <section key={g.grade ?? 'none'} className="overflow-hidden rounded-xl border border-line">
            <h3 className="m-0 flex justify-between gap-3 border-b border-line-soft bg-surface px-3.5 py-2.5 text-[13px] font-bold text-ink">
              {g.grade === null ? t('classes.noGrade') : t('classes.grade', { number: g.grade })}
              <span className="font-medium text-ink-muted">{t('classes.classCount', { count: g.rows.length })}</span>
            </h3>
            <ul className="m-0 list-none divide-y divide-line-soft p-0">
              {g.rows.map((u) => (
                <li key={u.classId} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                  <Link
                    to={`${base}/timetable/class/${encodeURIComponent(u.classId)}`}
                    aria-label={t('classes.openClass', { name: u.className })}
                    className="min-w-11 font-bold text-brand"
                  >
                    {u.className}
                  </Link>
                  <span className="min-w-0 flex-1 text-[13px] text-ink-soft">{source(u)}</span>
                  {status(u)}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {activities > 0 && (
          <section className="overflow-hidden rounded-xl border border-line">
            <h3 className="m-0 border-b border-line-soft bg-surface px-3.5 py-2.5 text-[13px] font-bold text-ink">{t('classes.otherTitle')}</h3>
            <div className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
              <span className="min-w-0 flex-1 text-ink">{t('classes.activities', { count: activities })}</span>
              <Link to={`${base}/templates`} className="font-semibold text-brand">
                {t('classes.openTemplates')}
              </Link>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
