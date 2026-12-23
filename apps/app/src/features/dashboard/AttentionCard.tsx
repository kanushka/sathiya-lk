// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { Warning } from '@sathiya/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '../../ui/Badge';
import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';
import type { AttentionItem } from './model';

const KINDS: [Warning['kind'], string][] = [
  ['orphaned', 'publish.problems.orphaned'],
  ['over-limit', 'publish.problems.overLimit'],
  ['over-target', 'publish.problems.overTarget'],
  ['group-no-teacher', 'publish.problems.groupNoTeacher'],
];

export interface AttentionCardProps {
  items: AttentionItem[];
  /** Teachers with no periods. */
  idle?: number;
  /** Waiting join requests. */
  requests?: number;
  base: string;
  phone: boolean;
  /** One summary line per problem type, for narrow cards. */
  stacked?: boolean;
  className?: string;
}

export function AttentionCard({ items, idle = 0, requests = 0, base, phone, stacked = phone, className }: AttentionCardProps) {
  const { t } = useTranslation('dashboard');
  const { t: tc } = useTranslation('common');
  const total = items.length + idle + requests;

  if (total === 0) {
    return (
      <section className={cx('rounded-[14px] border border-line-soft bg-white', phone ? 'p-4' : 'p-5', className)}>
        <h2 className="m-0 mb-3 text-[17px] font-bold">{t('attention.title')}</h2>
        <p className="m-0 text-sm text-ink-muted">{t('attention.none')}</p>
      </section>
    );
  }

  const summary = KINDS.map(([kind, key]) => ({ key, count: items.filter((i) => i.kind === kind).length }))
    .concat({ key: 'more.idle', count: idle }, { key: 'more.joinRequests', count: requests })
    .filter((s) => s.count > 0);

  const rows = items.map((i) => {
    const params = {
      ...i.params,
      ...(i.day !== undefined && { dayName: tc(`days.long.${i.day}`) }),
      ...(i.days && { days: i.days.map((d) => `${tc(`days.short.${d.day}`)} ${d.n}`).join(' · ') }),
    };
    return { key: i.key, to: base + i.to, high: i.severity === 'high', title: t(`attention.${i.kind}.title`, params), detail: t(`attention.${i.kind}.detail`, params) };
  });
  if (idle > 0) rows.push({ key: 'idle', to: `${base}/timetable/teacher`, high: false, title: t('more.idle', { count: idle }), detail: t('more.idleDetail') });
  if (requests > 0) rows.push({ key: 'join', to: `${base}/teachers`, high: false, title: t('more.joinRequests', { count: requests }), detail: t('more.joinDetail') });

  return (
    <details className={cx('group rounded-[14px] border border-warning-line bg-white', className)}>
      <summary
        className={cx(
          'relative flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-[13px] bg-warning-soft/40 group-open:rounded-b-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden',
          phone ? 'px-4 py-3' : 'px-5 py-4',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <h2 className="m-0 text-[17px] font-bold">{t('attention.title')}</h2>
            <Badge tone="warning">{total}</Badge>
          </span>
          <span className={cx('mt-1 flex text-[13px] text-ink-soft', stacked ? 'flex-col' : 'flex-wrap')}>
            {summary.map((s, n) => (
              <span key={s.key}>
                {n > 0 && !stacked && (
                  <span aria-hidden="true" className="px-1.5">
                    ·
                  </span>
                )}
                <span>{t(s.key, { count: s.count })}</span>
              </span>
            ))}
          </span>
        </span>
        <Icon name="chevronDown" size={16} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
      </summary>
      <ul className={cx('m-0 list-none py-0', phone ? 'px-4' : 'px-5')}>
        {rows.map((r) => (
          <li key={r.key} className="border-t border-line-soft">
            <Link to={r.to} className="flex gap-3 py-3 text-ink no-underline">
              <span aria-hidden="true" className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', r.high ? 'bg-danger' : 'bg-fill-warning')} />
              <span className="min-w-0">
                <strong className="block text-sm">{r.title}</strong>
                <span className="text-[13px] text-ink-soft">{r.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
