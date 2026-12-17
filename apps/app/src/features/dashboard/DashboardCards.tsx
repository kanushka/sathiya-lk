// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { formatAmountPair, pickName, teacherDisplayName, type Lang, type SchoolContext } from '@sathiya/core';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { cx } from '../../ui/cx';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { useToast } from '../../ui/Toast';
import type { ClassChange, ReliefLeader, ReliefToday, SubjectLeft, TeacherLoadRow } from './phases';

const COLLAPSED = 7;

export function DashCard({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0 rounded-[14px] border border-line-soft bg-white p-4 md:p-5', className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="m-0 text-[17px] font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Legend = ({ children }: { children: ReactNode }) => <span className="text-[13px] text-ink-soft">{children}</span>;

const CardLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="text-[13px] font-semibold text-brand no-underline hover:underline">
    {children}
  </Link>
);

type BarTone = 'neutral' | 'warning' | 'danger' | 'muted';
const fillClass: Record<BarTone, string> = { neutral: 'bg-ink-soft', warning: 'bg-fill-warning', danger: 'bg-danger', muted: 'bg-line-hover' };

function BarRow({ to, name, sub, ratio, tone, value, valueClass }: { to: string; name: string; sub?: string; ratio: number; tone: BarTone; value: string; valueClass?: string }) {
  return (
    <Link
      to={to}
      className="grid grid-cols-[minmax(110px,170px)_1fr_auto] items-center gap-3 border-t border-line-soft py-2.5 text-sm text-ink no-underline hover:bg-surface"
    >
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        {sub && <span className="block truncate text-xs text-ink-muted">{sub}</span>}
      </span>
      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-line-soft">
        <span className={cx('block h-full rounded-full', fillClass[tone])} style={{ width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` }} />
      </span>
      <span className={cx('text-right text-[13px] font-semibold tabular-nums', valueClass)}>{value}</span>
    </Link>
  );
}

function ShowMore({ total, open, onToggle, ns }: { total: number; open: boolean; onToggle: () => void; ns: string }) {
  const { t } = useTranslation('dashboard');
  if (total <= COLLAPSED) return null;
  return (
    <Button variant="link" size="sm" className="mt-2" onClick={onToggle}>
      {open ? t(`${ns}.showFewer`) : t(`${ns}.showAll`, { count: total })}
    </Button>
  );
}

export function SubjectsLeftCard({ left, done, lang, to }: { left: SubjectLeft[]; done: SubjectLeft[]; lang: Lang; to: string }) {
  const { t } = useTranslation('dashboard');
  const [open, setOpen] = useState(false);
  const shown = open ? left : left.slice(0, COLLAPSED);
  return (
    <DashCard title={t('subjects.title')} aside={<Legend>{t('subjects.legend')}</Legend>} className="flex-[1_1_420px]">
      {left.length === 0 && <p className="m-0 text-sm text-ink-muted">{t('subjects.allDone')}</p>}
      {shown.map((s) => (
        <BarRow
          key={s.key}
          to={to}
          name={pickName(s.name, lang)}
          sub={t('subjects.classesLeft', { count: s.classesLeft })}
          ratio={s.placed / s.needed}
          tone={s.placed === 0 ? 'danger' : 'warning'}
          value={formatAmountPair(s.placed, s.needed, s.unit, lang)}
          valueClass={s.placed === 0 ? 'text-danger' : undefined}
        />
      ))}
      <ShowMore total={left.length} open={open} onToggle={() => setOpen(!open)} ns="subjects" />
      {left.length > 0 && done.length > 0 && <p className="mb-0 mt-3 text-[13px] text-ink-soft">{t('subjects.done', { count: done.length })}</p>}
    </DashCard>
  );
}

type LoadFilter = 'all' | 'over' | 'free';
const loadTone: Record<TeacherLoadRow['status'], BarTone> = { over: 'danger', ok: 'neutral', under: 'muted', none: 'muted' };

export function TeacherLoadCard({ rows, lang, teacherLink }: { rows: TeacherLoadRow[]; lang: Lang; teacherLink: (id: string) => string }) {
  const { t } = useTranslation('dashboard');
  const [filter, setFilter] = useState<LoadFilter>('all');
  const [open, setOpen] = useState(false);
  const over = rows.filter((r) => r.status === 'over');
  const free = rows.filter((r) => r.status === 'none' || r.status === 'under');
  const list = filter === 'over' ? over : filter === 'free' ? [...free].sort((a, b) => a.periods - b.periods) : rows;
  const shown = open ? list : list.slice(0, COLLAPSED);
  const subOf = (r: TeacherLoadRow) => {
    const subjectNote = r.status === 'ok' ? '' : t(`load.${r.status}-status`, { min: r.teacher.minPerWeek });
    return [r.teacher.staffId, subjectNote].filter(Boolean).join(' · ');
  };
  return (
    <DashCard title={t('load.title')} aside={<Legend>{t('load.legend')}</Legend>} className="flex-[1_1_420px]">
      <SegmentedControl<LoadFilter>
        aria-label={t('load.filter')}
        size="sm"
        className="mb-2"
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setOpen(false);
        }}
        options={[
          { value: 'all', label: t('load.all', { count: rows.length }) },
          { value: 'over', label: t('load.over', { count: over.length }) },
          { value: 'free', label: t('load.free', { count: free.length }) },
        ]}
      />
      {list.length === 0 && <p className="m-0 border-t border-line-soft pt-3 text-sm text-ink-muted">{t('load.empty')}</p>}
      {shown.map((r) => (
        <BarRow
          key={r.teacher.id}
          to={teacherLink(r.teacher.id)}
          name={teacherDisplayName(r.teacher, lang)}
          sub={subOf(r)}
          ratio={r.max ? r.periods / r.max : 0}
          tone={loadTone[r.status]}
          value={`${r.periods} / ${r.max}`}
          valueClass={r.status === 'over' ? 'text-danger' : r.status === 'none' ? 'text-ink-muted' : undefined}
        />
      ))}
      <ShowMore total={list.length} open={open} onToggle={() => setOpen(!open)} ns="load" />
      <p className="mb-0 mt-3 text-[13px] text-ink-soft">{t('load.note')}</p>
    </DashCard>
  );
}

export function TodayCard({ today, dateLabel, weekend, reliefLink }: { today: ReliefToday; dateLabel: string; weekend: boolean; reliefLink: string }) {
  const { t } = useTranslation('dashboard');
  const { t: tr } = useTranslation('relief');
  const total = today.covered + today.open;
  return (
    <DashCard title={t('live.today.title', { date: dateLabel })} aside={<CardLink to={reliefLink}>{t('live.today.open')}</CardLink>} className="flex-[2_1_480px]">
      {weekend ? (
        <p className="m-0 text-sm text-ink-muted">{t('live.today.weekend')}</p>
      ) : today.absent.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">{t('live.today.none')}</p>
      ) : (
        <>
          {total > 0 && (
            <>
              <div
                role="img"
                aria-label={t('live.today.progress', { covered: today.covered, total })}
                className="mb-1.5 flex h-2.5 overflow-hidden rounded-full bg-line-soft"
              >
                <span className="bg-success" style={{ width: `${(today.covered / total) * 100}%` }} />
                <span className="bg-fill-warning" style={{ width: `${(today.open / total) * 100}%` }} />
              </div>
              <div className="mb-2 flex flex-wrap gap-3.5 text-xs text-ink-soft">
                {today.covered > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" />
                    {t('live.today.covered', { count: today.covered })}
                  </span>
                )}
                {today.open > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full bg-fill-warning" />
                    {t('live.today.still', { count: today.open })}
                  </span>
                )}
              </div>
            </>
          )}
          {today.absent.map((a) => (
            <div key={a.teacherId} className="flex flex-wrap items-start gap-3 border-t border-line-soft py-3">
              <div className="min-w-0 flex-[1_1_180px]">
                <strong className="block text-sm">{a.name}</strong>
                <span className="text-[13px] text-ink-soft">{tr(`types.${a.type}`)}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {a.slots.length === 0 && <span className="text-[13px] text-ink-muted">{t('live.today.noPeriods')}</span>}
                {a.slots.map((s) => (
                  <Link
                    key={`${s.period}-${s.classes}`}
                    to={reliefLink}
                    className={cx(
                      'inline-flex h-[26px] items-center gap-1.5 rounded-md px-2 text-xs font-bold no-underline',
                      s.coveredBy ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
                    )}
                  >
                    {t('live.today.period', { n: s.period })} · {s.classes}
                    <span className="font-medium">{s.coveredBy ?? t('live.today.openSlot')}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </DashCard>
  );
}

export function StaffCard({
  ctx,
  lang,
  joinUrl,
  requests,
  teachersLink,
}: {
  ctx: SchoolContext;
  lang: Lang;
  joinUrl: string | null;
  requests: number;
  teachersLink: string;
}) {
  const { t } = useTranslation('dashboard');
  const { t: tc } = useTranslation('common');
  const toast = useToast();
  const total = ctx.teachers.length;
  const notJoined = ctx.teachers.filter((x) => !x.uid);
  const joined = total - notJoined.length;
  const now = Date.now();
  const copy = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      toast.show(t('live.staff.copied'));
    } catch {
      toast.show(tc('clipboard.failed'), 'error');
    }
  };
  return (
    <DashCard title={t('live.staff.title')} aside={<CardLink to={teachersLink}>{t('live.staff.teachers')}</CardLink>} className="min-w-[280px] flex-[1_1_300px]">
      <p className="m-0 text-[28px] font-extrabold">{t('live.staff.joined', { joined, total })}</p>
      <div role="img" aria-label={t('live.staff.joined', { joined, total })} className="my-2 flex h-2.5 overflow-hidden rounded-full bg-line-soft">
        <span className="bg-success" style={{ width: total ? `${(joined / total) * 100}%` : '0%' }} />
      </div>
      <p className="mb-3.5 mt-0 text-[13px] text-ink-soft">
        {notJoined.length === 0 ? t('live.staff.allJoined') : t('live.staff.notJoined', { count: notJoined.length })}
      </p>
      <div className="mb-1.5 flex flex-wrap gap-2">
        {joinUrl ? (
          <Button size="sm" onClick={() => void copy()}>
            {t('live.staff.copy')}
          </Button>
        ) : (
          <Link to={teachersLink} className="text-[13px] font-semibold text-brand no-underline hover:underline">
            {t('live.staff.linkOff')}
          </Link>
        )}
        {requests > 0 && (
          <Link to={teachersLink} className="no-underline">
            <Badge tone="warning">{t('live.staff.requests', { count: requests })}</Badge>
          </Link>
        )}
      </div>
      {notJoined.slice(0, 3).map((x) => (
        <div key={x.id} className="flex justify-between gap-2.5 border-t border-line-soft py-2 text-sm">
          <span className="min-w-0 truncate">{teacherDisplayName(x, lang)}</span>
          <span className="shrink-0 text-[13px] text-ink-muted">
            {x.inviteExpiresAt && x.inviteExpiresAt > now ? t('live.staff.invited') : t('live.staff.notInvited')}
          </span>
        </div>
      ))}
      {notJoined.length > 3 && (
        <p className="m-0 border-t border-line-soft pt-2 text-[13px] text-ink-soft">{t('live.staff.more', { count: notJoined.length - 3 })}</p>
      )}
    </DashCard>
  );
}

export function ReliefYearCard({ rows, average, lang, teacherLink }: { rows: ReliefLeader[]; average: number; lang: Lang; teacherLink: (id: string) => string }) {
  const { t } = useTranslation('dashboard');
  const top = rows[0]?.count ?? 0;
  return (
    <DashCard title={t('live.reliefYear.title')} aside={<Legend>{t('live.reliefYear.legend')}</Legend>} className="flex-[1_1_420px]">
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">{t('live.reliefYear.none')}</p>
      ) : (
        <>
          {rows.map((r) => (
            <BarRow
              key={r.teacher.id}
              to={teacherLink(r.teacher.id)}
              name={teacherDisplayName(r.teacher, lang)}
              sub={r.teacher.staffId}
              ratio={top ? r.count / top : 0}
              tone={r.count >= 5 && r.count >= average * 2 ? 'warning' : 'neutral'}
              value={String(r.count)}
            />
          ))}
          <p className="mb-0 mt-3 text-[13px] text-ink-soft">{t('live.reliefYear.average', { n: average })}</p>
        </>
      )}
    </DashCard>
  );
}

export function ChangesCard({
  changes,
  publishedOn,
  failed,
  classLink,
  onPublish,
  canPublish,
}: {
  changes: ClassChange[] | null;
  publishedOn: string | null;
  failed: boolean;
  classLink: (id: string) => string;
  onPublish: () => void;
  canPublish: boolean;
}) {
  const { t } = useTranslation('dashboard');
  const [open, setOpen] = useState(false);
  const list = changes ?? [];
  const shown = open ? list : list.slice(0, COLLAPSED);
  return (
    <DashCard
      title={t('live.changes.title')}
      aside={list.length > 0 ? <Badge tone="warning">{t('live.changes.count', { count: list.length })}</Badge> : undefined}
      className="flex-[1_1_420px]"
    >
      {failed ? (
        <p className="m-0 text-sm text-danger">{t('live.changes.loadFailed')}</p>
      ) : changes === null ? null : list.length === 0 ? (
        <p className="m-0 text-sm text-ink-muted">{t('live.changes.none')}</p>
      ) : (
        <>
          {publishedOn && <p className="mb-1.5 mt-0 text-[13px] text-ink-soft">{t('live.changes.publishedOn', { date: publishedOn })}</p>}
          {shown.map((c) => (
            <Link key={c.classId} to={classLink(c.classId)} className="flex justify-between gap-3 border-t border-line-soft py-2.5 text-sm text-ink no-underline hover:bg-surface">
              <strong>{c.className}</strong>
              <span className="text-[13px] text-ink-soft">{t('live.changes.periods', { count: c.periods })}</span>
            </Link>
          ))}
          {list.length > COLLAPSED && (
            <Button variant="link" size="sm" className="mt-2" onClick={() => setOpen(!open)}>
              {open ? t('subjects.showFewer') : t('subjects.showAll', { count: list.length })}
            </Button>
          )}
          {canPublish && (
            <div className="mt-3 flex justify-end">
              <Button variant="primary" onClick={onPublish}>
                {t('live.changes.publish')}
              </Button>
            </div>
          )}
        </>
      )}
    </DashCard>
  );
}
