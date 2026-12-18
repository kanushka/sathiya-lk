// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { formatSummary } from '@sathiya/core';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../app/AuthProvider';
import { PendingNote, useSchoolPending } from '../../app/PendingReview';
import { useSchool, useYear } from '../../app/SchoolProvider';
import { useReadOnly } from '../../ui/AdminLayout';
import { Button, buttonClass } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { PHONE_QUERY, useMediaQuery } from '../../ui/PhoneNotice';
import { Select } from '../../ui/Select';
import { colomboNow, greetingKey } from '../teacher/colomboNow';
import { useAdminBase } from '../timetable/paths';
import * as api from './api';
import { ChangesCard, ReliefYearCard, StaffCard, SubjectsLeftCard, TeacherLoadCard, TodayCard } from './DashboardCards';
import { ExportModal } from './ExportModal';
import { attentionItems, classChips, dashboardStats, publishProblems, type ChipStatus } from './model';
import { NewYearModal } from './NewYearModal';
import { reliefLeaders, reliefToday, subjectsLeft, teacherLoads, unpublishedChanges } from './phases';
import { PublishModal } from './PublishModal';
import { useLiveDashboard } from './useLiveDashboard';
import { schoolJoinUrl } from '../teachers/links';

const chipClass: Record<ChipStatus, string> = {
  complete: 'bg-success-soft text-success',
  partial: 'bg-warning-soft text-warning',
  empty: 'bg-surface-3 text-ink-soft',
};

export function DashboardPage() {
  const { t, i18n } = useTranslation('dashboard');
  const { t: tc } = useTranslation('common');
  const lang = i18n.language === 'si' ? 'si' : 'en';
  const school = useSchool();
  const { years, yearId, setYearId, entries } = useYear();
  const readOnly = useReadOnly();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const pending = useSchoolPending();
  const { user } = useAuth();
  const base = useAdminBase();
  const [dialog, setDialog] = useState<'new' | 'publish' | 'export' | null>(null);

  const sid = school.school.id;
  const year = years.find((y) => y.id === yearId);
  const stats = dashboardStats(school, entries);
  const groups = classChips(school, entries);
  const items = attentionItems(school, entries, lang);
  const firstClass = groups[0]?.classes[0];
  const live = year?.status === 'published' && year.id === school.school.activeYearId;
  const liveData = useLiveDashboard(sid, live && year ? year.id : null, !readOnly);
  const loads = useMemo(() => teacherLoads(school, entries), [school, entries]);
  const subjects = useMemo(() => subjectsLeft(school, entries), [school, entries]);
  const changes = useMemo(
    () => (live && year && liveData.published ? unpublishedChanges(school, entries, year, liveData.published) : null),
    [live, year, liveData.published, school, entries],
  );
  const relief = reliefToday(school, liveData.reliefDay, lang);
  const leaders = reliefLeaders(school, liveData.reliefStats);
  const idle = loads.filter((r) => r.status === 'none').length;
  const classLink = (id: string) => `${base}/timetable/class?c=${encodeURIComponent(id)}`;
  const teacherLink = (id: string) => `${base}/timetable/teacher?t=${encodeURIComponent(id)}`;
  const dateFmt = (d: Date, weekday = true) => {
    const c = colomboNow(d);
    const date = `${c.getDate()} ${tc(`months.${c.getMonth()}`)}`;
    return weekday ? `${tc(`weekdays.${c.getDay()}`)} ${date}` : date;
  };

  const newYear = !readOnly && year && (
    <Button onClick={() => setDialog('new')}>{t('year.new')}</Button>
  );
  const firstYear = !readOnly && (
    <Button variant="primary" onClick={() => setDialog('new')}>
      {t('year.new')}
    </Button>
  );
  const exportButton = (size?: 'lg') =>
    !readOnly &&
    year && (
      <Button size={size} disabled={pending} aria-describedby={pending ? 'publish-locked' : undefined} onClick={() => setDialog('export')}>
        <Icon name={pending ? 'lock' : 'download'} size={16} strokeWidth={pending ? 2 : 1.8} />
        {t('export.button')}
      </Button>
    );
  const title = year ? t('page.title', { year: year.label }) : t('shell:nav.dashboard');

  const joined = school.teachers.filter((x) => x.uid).length;
  const reliefTotal = relief.covered + relief.open;
  const weekend = liveData.today.day === null;
  const statCards: { label: string; value: string; sub: string; tone: string; to?: string }[] = live
    ? [
        { label: t('live.stats.absent'), value: weekend ? '–' : String(relief.absent.length), sub: weekend ? t('live.stats.noSchool') : t('live.stats.absentSub'), tone: 'text-ink', to: `${base}/relief` },
        {
          label: t('live.stats.relief'),
          value: `${relief.covered} / ${reliefTotal}`,
          sub: relief.open > 0 ? t('live.stats.reliefOpen', { count: relief.open }) : t('live.stats.reliefDone'),
          tone: relief.open > 0 ? 'text-warning' : 'text-ink',
          to: `${base}/relief`,
        },
        { label: t('live.stats.joined'), value: `${joined} / ${school.teachers.length}`, sub: t('live.stats.joinedSub'), tone: 'text-ink', to: `${base}/teachers` },
        { label: t('live.stats.changes'), value: changes ? String(changes.length) : '–', sub: t('live.stats.changesSub', { count: changes?.length ?? 0 }), tone: 'text-ink' },
      ]
    : [
        { label: t('stats.complete'), value: `${stats.classesComplete} / ${stats.classCount}`, sub: t('stats.completeSub'), tone: 'text-ink' },
        { label: t('stats.empty'), value: String(stats.emptySlots), sub: t('stats.emptySub'), tone: 'text-ink' },
        { label: t('stats.clashes'), value: String(stats.clashes), sub: t('stats.clashesSub'), tone: stats.clashes === 0 ? 'text-success' : 'text-danger' },
        { label: t('stats.over'), value: String(stats.overLimit), sub: t('stats.overSub'), tone: stats.overLimit === 0 ? 'text-success' : 'text-danger', to: stats.overLimit > 0 ? `${base}/timetable/teacher` : undefined },
      ];
  const statBox = (s: (typeof statCards)[number], body: ReactNode, className: string) =>
    s.to ? (
      <Link key={s.label} to={s.to} className={cx(className, 'block text-ink no-underline hover:border-line-strong')}>
        {body}
      </Link>
    ) : (
      <div key={s.label} className={className}>
        {body}
      </div>
    );

  const greeting = !readOnly && (
    <p className="m-0 text-sm text-ink-soft">
      {t(`teacher:greeting.${greetingKey(colomboNow(new Date()).getHours())}`)}
      {user?.displayName ? `, ${user.displayName}` : ''}
    </p>
  );
  const yearSelect = years.length > 0 && (
    <Select
      aria-label={t('year.select')}
      value={yearId}
      onChange={setYearId}
      className={isPhone ? 'w-full [&>button]:h-11' : 'w-[200px]'}
      options={years.map((y) => ({
        value: y.id,
        label: `${y.label} · ${t(y.status === 'published' ? 'year.published' : 'year.draft')}`,
      }))}
    />
  );

  const phoneHeader = (
    <div className="mb-4 flex flex-col gap-2.5">
      <div>
        {greeting}
        <h1 className="mb-0 mt-0.5 text-[22px] font-bold tracking-tight text-ink">{title}</h1>
      </div>
      {(yearSelect || newYear) && (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{yearSelect}</div>
          {newYear && (
            <Button size="lg" onClick={() => setDialog('new')}>
              {t('year.new')}
            </Button>
          )}
        </div>
      )}
      {(firstClass || (!readOnly && year)) && (
        <div className="grid grid-cols-2 gap-2">
          {live && (
            <Link to={`${base}/relief`} className={cx(buttonClass({ variant: 'primary', size: 'lg' }), 'no-underline')}>
              {t('page.relief')}
            </Link>
          )}
          {firstClass && !live && (
            <Link to={`${base}/timetable/class?c=${firstClass.id}`} className={cx(buttonClass({ variant: 'primary', size: 'lg' }), 'no-underline')}>
              {t('page.continue')}
            </Link>
          )}
          {!readOnly && year && (
            <Button size="lg" aria-label={t('publish.button')} disabled={pending} aria-describedby={pending ? 'publish-locked' : undefined} onClick={() => setDialog('publish')}>
              {t('publish.short')}
            </Button>
          )}
        </div>
      )}
      {exportButton('lg')}
      {!readOnly && year && pending && <PendingNote id="publish-locked" />}
    </div>
  );

  const attentionLinks = items.map((i) => {
    const params = { ...i.params, ...(i.day !== undefined && { dayName: tc(`days.long.${i.day}`) }) };
    return (
      <Link key={i.key} to={base + i.to} className="flex gap-3 border-t border-line-soft py-3 text-ink no-underline">
        <span
          aria-hidden="true"
          className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', i.severity === 'high' ? 'bg-danger' : 'bg-fill-warning')}
        />
        <span>
          <strong className="block text-sm">{t(`attention.${i.kind}.title`, params)}</strong>
          <span className="text-[13px] text-ink-soft">{t(`attention.${i.kind}.detail`, params)}</span>
        </span>
      </Link>
    );
  });

  return (
    <div>
      {isPhone ? phoneHeader : (
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          {greeting}
          <h1 className="mb-0 mt-1 text-[28px] font-bold tracking-tight text-ink">
            {title}
          </h1>
        </div>
        <div className="flex flex-col items-end gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {yearSelect}
          {newYear}
          {live && (
            <Link to={`${base}/relief`} className={cx(buttonClass({ variant: 'primary' }), 'no-underline')}>
              {t('page.relief')}
            </Link>
          )}
          {firstClass && (
            <Link to={`${base}/timetable/class?c=${firstClass.id}`} className={cx(buttonClass({ variant: live ? 'secondary' : 'primary' }), 'no-underline')}>
              {t('page.continue')}
            </Link>
          )}
          {!readOnly && year && (
            <Button disabled={pending} aria-describedby={pending ? 'publish-locked' : undefined} onClick={() => setDialog('publish')}>
              {t('publish.button')}
            </Button>
          )}
          {exportButton()}
        </div>
        {!readOnly && year && pending && <PendingNote id="publish-locked" />}
        </div>
      </div>
      )}

      {!year ? (
        <EmptyState icon="calendar" title={t('page.noYear')} body={t('page.noYearBody')} action={firstYear || undefined} />
      ) : (
        <>
          {isPhone ? (
            <div className="mb-4 grid grid-cols-2 gap-2.5">
              {statCards.map((s) =>
                statBox(
                  s,
                  <>
                    <p className="m-0 text-xs text-ink-soft">{s.label}</p>
                    <p className={cx('mb-0 mt-1 text-[22px] font-extrabold leading-tight', s.tone)}>{s.value}</p>
                  </>,
                  'rounded-[14px] border border-line-soft bg-white px-3.5 py-3',
                ),
              )}
            </div>
          ) : (
          <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
            {statCards.map((s) =>
              statBox(
                s,
                <>
                  <p className="m-0 text-[13px] text-ink-soft">{s.label}</p>
                  <p className={cx('mb-0 mt-1.5 text-[28px] font-extrabold', s.tone)}>{s.value}</p>
                  <p className="mb-0 mt-1 text-[13px] text-ink-soft">{s.sub}</p>
                </>,
                'rounded-[14px] border border-line-soft bg-white px-5 py-[18px]',
              ),
            )}
          </div>
          )}

          {!live && (
          <div className={cx('flex flex-wrap items-start', isPhone ? 'gap-4' : 'gap-5')}>
            <section className={cx('min-w-0 flex-[2_1_480px] md:min-w-[420px] rounded-[14px] border border-line-soft bg-white', isPhone ? 'p-4' : 'p-5')}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="m-0 text-[17px] font-bold">{t('classes.title')}</h2>
                <span className="text-[13px] text-ink-soft">{t('classes.legend')}</span>
              </div>
              {groups.length === 0 && <p className="m-0 text-sm text-ink-muted">{t('classes.none')}</p>}
              {groups.map((g) => (
                <div key={g.gradeId} className="flex items-center gap-3.5 border-t border-line-soft py-2.5">
                  <strong className={cx('shrink-0 text-sm', isPhone ? 'w-[72px]' : 'w-[90px]')}>{t('classes.grade', { n: g.number })}</strong>
                  <div className="flex flex-1 flex-wrap gap-2">
                    {g.classes.map((c) => (
                      <Link
                        key={c.id}
                        to={`${base}/timetable/class?c=${c.id}`}
                        className={cx('inline-flex gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-bold no-underline', chipClass[c.status])}
                      >
                        {c.name} <span className="font-medium opacity-80">{formatSummary(c.summary, lang)}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </section>

            <section className={cx('min-w-[280px] flex-[1_1_300px] rounded-[14px] border border-line-soft bg-white', isPhone ? 'p-4' : 'p-5')}>
              <h2 className="m-0 mb-3 text-[17px] font-bold">{t('attention.title')}</h2>
              {items.length === 0 && idle === 0 && liveData.requests === 0 && <p className="m-0 text-sm text-ink-muted">{t('attention.none')}</p>}
              {attentionLinks}
              {[
                idle > 0 && { key: 'idle', to: `${base}/timetable/teacher`, title: t('more.idle', { count: idle }), detail: t('more.idleDetail') },
                liveData.requests > 0 && { key: 'join', to: `${base}/teachers`, title: t('more.joinRequests', { count: liveData.requests }), detail: t('more.joinDetail') },
              ]
                .filter((x) => !!x)
                .map((x) => (
                  <Link key={x.key} to={x.to} className="flex gap-3 border-t border-line-soft py-3 text-ink no-underline">
                    <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-fill-warning" />
                    <span>
                      <strong className="block text-sm">{x.title}</strong>
                      <span className="text-[13px] text-ink-soft">{x.detail}</span>
                    </span>
                  </Link>
                ))}
            </section>
          </div>
          )}

          {!live && (
            <div className={cx('mt-5 flex flex-wrap items-start', isPhone ? 'gap-4' : 'gap-5')}>
              <SubjectsLeftCard left={subjects.left} done={subjects.done} lang={lang} to={firstClass ? classLink(firstClass.id) : `${base}/timetable/class`} />
              <TeacherLoadCard rows={loads} lang={lang} teacherLink={teacherLink} />
            </div>
          )}

          {live && year && (
            <>
              {items.length > 0 && (
                <section className={cx('mb-5 rounded-[14px] border border-line-soft bg-white', isPhone ? 'p-4' : 'p-5')}>
                  <h2 className="m-0 mb-3 text-[17px] font-bold">{t('attention.title')}</h2>
                  {attentionLinks}
                </section>
              )}
              <div className={cx('flex flex-wrap items-start', isPhone ? 'gap-4' : 'gap-5')}>
                <TodayCard today={relief} weekend={weekend} dateLabel={dateFmt(new Date())} reliefLink={`${base}/relief`} />
                <StaffCard
                  ctx={school}
                  lang={lang}
                  requests={liveData.requests}
                  teachersLink={`${base}/teachers`}
                  joinUrl={liveData.joinToken ? schoolJoinUrl(window.location.origin, sid, liveData.joinToken) : null}
                />
              </div>
              <div className={cx('mt-5 flex flex-wrap items-start', isPhone ? 'gap-4' : 'gap-5')}>
                <ReliefYearCard rows={leaders.rows} average={leaders.average} lang={lang} teacherLink={teacherLink} />
                <ChangesCard
                  changes={changes}
                  failed={liveData.publishedFailed}
                  publishedOn={year.publishedAt ? dateFmt(new Date(year.publishedAt), false) : null}
                  classLink={classLink}
                  canPublish={!readOnly && !pending}
                  onPublish={() => setDialog('publish')}
                />
              </div>
            </>
          )}
        </>
      )}

      {dialog === 'new' && (
        <NewYearModal
          existingLabels={years.map((y) => y.label)}
          onClose={() => setDialog(null)}
          onCreate={async (label) => {
            setYearId(await api.createYear(sid, label));
          }}
        />
      )}
      {dialog === 'export' && year && !pending && <ExportModal ctx={school} entries={entries} year={year} onClose={() => setDialog(null)} />}
      {dialog === 'publish' && year && !pending && (
        <PublishModal
          yearLabel={year.label}
          problems={publishProblems(school, entries)}
          onClose={() => setDialog(null)}
          onPublish={async () => {
            const res = await api.publishYear(sid, year.id);
            return t('publish.done', { classes: res.classes, teachers: res.teachers });
          }}
        />
      )}
    </div>
  );
}
