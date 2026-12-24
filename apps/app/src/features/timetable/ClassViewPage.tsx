// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import {
  classPlacement,
  effectivePlan,
  formatSummaryAmount,
  fillWithClassTeacher,
  groupSpecIsCurrent,
  latestGroupSpec,
  pickName,
  planKey,
  periodsFor,
  placementSummary,
  rowsFor,
  teacherDisplayName,
  windowOf,
  type DayIndex,
  type Entry,
  type EntryDraft,
  type FillPlan,
  type PlanItem,
  type SchoolClass,
  type SchoolContext,
  type TemplateRow,
} from '@sathiya/core';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLang } from '../../app/LangProvider';
import { LockedButton, useSchoolPending } from '../../app/PendingReview';
import { useSchool, useYear } from '../../app/SchoolProvider';
import { useReadOnly } from '../../ui/AdminLayout';
import { ActionMenu, type ActionMenuItem } from '../../ui/ActionMenu';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { LinkButton } from '../../ui/LinkButton';
import { PageHeader } from '../../ui/PageHeader';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { LoadingState } from '../../ui/LoadingState';
import { Modal } from '../../ui/Modal';
import { PHONE_QUERY, useMediaQuery } from '../../ui/PhoneNotice';
import { Select } from '../../ui/Select';
import { AssignPicker } from './AssignPicker';
import { BlockEditor } from './BlockEditor';
import { ClearClassModal } from './ClearClassModal';
import { blockKey, blockStateFor, isBlock, type BlockState } from './blockState';
import { NoYear } from './NoYear';
import { DayPicker, DayView, defaultDay, firstRun, ModeToggle, type TimetableMode } from './DayView';
import { classCellView, lessonName } from './labels';
import { MoveBar } from './MoveBar';
import { moveOverlayCell } from './moveOverlay';
import { OutsideTemplateList } from './OutsideTemplateList';
import { OUTSIDE_TEMPLATE_ID, pickInitial, rememberLast, useAdminBase } from './paths';
import { PinHeader, PinSection, PinSpacer } from './PinPanel';
import { pinOverlayCell } from './pinOverlay';
import { SavingNote } from './SavingNote';
import { SlotPicker } from './SlotPicker';
import { SubjectProgress } from './SubjectProgress';
import { TimetableGrid, type GridOverlay, type Slot } from './TimetableGrid';
import { useMoveMode } from './useMoveMode';
import { usePinExit } from './usePinExit';
import { usePinMode } from './usePinMode';
import { useTimetable } from './useTimetable';

const DAYS: DayIndex[] = [0, 1, 2, 3, 4];

export function sortedClasses(ctx: SchoolContext): SchoolClass[] {
  const num = (c: SchoolClass) => ctx.grades.find((g) => g.id === c.gradeId)?.number ?? 0;
  return [...ctx.classes].sort((a, b) => num(a) - num(b) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

function NoClasses() {
  const { t } = useTranslation('timetable');
  const readOnly = useReadOnly();
  const base = useAdminBase();
  const action = readOnly ? undefined : (
    <LinkButton variant="primary" to={`${base}/grades`}>
      {t('classView.setupGrades')}
    </LinkButton>
  );
  return (
    <>
      <PageHeader title={t('shell:nav.byClass')} />
      <EmptyState icon="classView" title={t('classView.noClassesTitle')} body={t('classView.noClassesBody')} action={action} />
    </>
  );
}

export function ClassIndexRedirect() {
  const [params] = useSearchParams();
  const ctx = useSchool();
  const year = useYear();
  const base = useAdminBase();
  const { t } = useTranslation('timetable');
  if (ctx.loading || year.loading) return <LoadingState />;
  if (!year.yearId) return <NoYear title={t('shell:nav.byClass')} />;
  const first = pickInitial('class', sortedClasses(ctx), params, ['class', 'c']);
  if (!first) return <NoClasses />;
  return <Navigate to={`${base}/timetable/class/${first.id}`} replace />;
}

export function ClassViewPage() {
  const { t } = useTranslation('timetable');
  const { classId } = useParams();
  const ctx = useSchool();
  const year = useYear();
  const classes = useMemo(() => sortedClasses(ctx), [ctx]);
  if (ctx.loading || year.loading) return <LoadingState />;
  if (!year.yearId) return <NoYear title={t('shell:nav.byClass')} />;
  if (classes.length === 0) return <NoClasses />;
  const cls = classes.find((c) => c.id === classId);
  const template = cls && ctx.templates.find((x) => x.id === cls.templateId);
  const grade = cls && ctx.grades.find((g) => g.id === cls.gradeId);
  if (!cls || !template || !grade) return <EmptyState icon="classView" title={t('classView.notFoundTitle')} body={t('classView.notFoundBody')} />;
  return <ClassView key={cls.id} cls={cls} classes={classes} />;
}

function ClassView({ cls, classes }: { cls: SchoolClass; classes: SchoolClass[] }) {
  const { t } = useTranslation('timetable');
  const { t: tc } = useTranslation('common');
  const { lang } = useLang();
  const readOnly = useReadOnly();
  const pending = useSchoolPending();
  const navigate = useNavigate();
  const base = useAdminBase();
  const { yearId } = useYear();
  const { ctx, entries, save, swap, remove, pending: saving } = useTimetable();
  const grade = ctx.grades.find((g) => g.id === cls.gradeId)!;
  const template = ctx.templates.find((x) => x.id === cls.templateId)!;
  const plan = effectivePlan(cls, grade);
  const classTeacher = ctx.teachers.find((x) => x.id === cls.classTeacherId);

  const [selected, setSelected] = useState<Slot | undefined>();
  const [picker, setPicker] = useState<{ day: DayIndex; period: number; editing: Entry } | null>(null);
  const [assign, setAssign] = useState<{ slot: Slot | null; subjectId?: string; groupKey?: string } | null>(null);
  const pin = usePinMode({ ctx, entries, save, remove, view: { kind: 'class' } });
  const { target: pinTarget, stop: stopPin } = pin;
  const pinOrigin = usePinExit(pinTarget, stopPin);
  const [block, setBlock] = useState<BlockState | null>(null);
  const [clearing, setClearing] = useState(false);
  const [fill, setFill] = useState<{ plan: FillPlan; drafts: EntryDraft[]; done: number; running: boolean } | null>(null);

  const rows = useMemo(() => Object.fromEntries(DAYS.map((d) => [d, rowsFor(template, d)])) as Record<DayIndex, TemplateRow[]>, [template]);
  const bySlot = useMemo(() => {
    const m = new Map<string, Entry>();
    for (const e of entries) if (e.classIds.includes(cls.id)) m.set(`${e.day}-${e.period}`, e);
    return m;
  }, [entries, cls.id]);
  const classEntries = useMemo(() => entries.filter((e) => e.classIds.includes(cls.id)), [entries, cls.id]);
  const entryAt = (day: DayIndex, period: number) => bySlot.get(`${day}-${period}`);
  const slots = useMemo(
    () =>
      DAYS.flatMap((d) =>
        periodsFor(template, d).map(({ period }) => {
          const e = bySlot.get(`${d}-${period}`);
          return { day: d, period, window: windowOf(template, d, period)!, inSlot: e ? [e] : [] };
        }),
      ),
    [template, bySlot],
  );
  const nameOf = (e: Entry) => lessonName(e, ctx, lang);
  const move = useMoveMode({ ctx, entries, save, swap, slots, nameOf });
  const moveOrigin = usePinExit(move.source, move.stop);
  const startMove = (e: Entry) => {
    moveOrigin.current = { day: e.day, period: e.period };
    setSelected({ day: e.day, period: e.period });
    move.start(e, { day: e.day, period: e.period });
  };
  const outside = useMemo(
    () => entries.filter((e) => e.classIds.includes(cls.id) && windowOf(template, e.day, e.period) === null).sort((a, b) => a.day - b.day || a.period - b.period),
    [entries, cls.id, template],
  );
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === `#${OUTSIDE_TEMPLATE_ID}`) document.getElementById(OUTSIDE_TEMPLATE_ID)?.scrollIntoView({ block: 'start' });
  }, [hash]);
  const fillPlan = useMemo(() => fillWithClassTeacher({ ctx, entries, classId: cls.id }), [ctx, entries, cls.id]);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [mode, setMode] = useState<TimetableMode>('day');
  const [day, setDay] = useState<DayIndex>(() => defaultDay());
  const [showHint] = useState(() => firstRun('sathiya.hint.classView'));
  const placed = useMemo(() => placementSummary(classPlacement(cls, entries, ctx).rows), [cls, entries, ctx]);
  const placedText = t('phone.placed', { placed: formatSummaryAmount(placed.placed, placed, lang), total: formatSummaryAmount(placed.needed, placed, lang) });
  const dayStat = (d: DayIndex) => {
    const periods = periodsFor(template, d);
    return { done: periods.filter((p) => entryAt(d, p.period)).length, total: periods.length };
  };

  const index = classes.findIndex((c) => c.id === cls.id);
  const go = (c: SchoolClass | undefined) => c && navigate(`${base}/timetable/class/${c.id}`, { replace: true });
  useEffect(() => rememberLast('class', cls.id), [cls.id]);
  const gradeNumber = (c: SchoolClass) => ctx.grades.find((g) => g.id === c.gradeId)?.number ?? '';

  function onActivate(day: DayIndex, period: number) {
    if (readOnly || windowOf(template, day, period) === null) return;
    if (move.source) {
      moveOrigin.current = { day, period };
      void move.drop(day, period);
      return;
    }
    move.dismiss();
    if (pinTarget) {
      void pin.toggle(day, period);
      return;
    }
    const e = entryAt(day, period);
    if (!e) {
      pinOrigin.current = { day, period };
      setAssign({ slot: { day, period } });
    }
    else if (isBlock(e)) setBlock(blockStateFor(e, ctx, cls.id));
    else setPicker({ day, period, editing: e });
  }

  function onClear(day: DayIndex, period: number) {
    if (readOnly || move.source) return;
    move.dismiss();
    if (pinTarget) {
      if (pin.cellAt(day, period)?.kind === 'pinned') void pin.toggle(day, period);
      return;
    }
    const e = entryAt(day, period);
    if (!e) return;
    if (e.classIds.length > 1) setBlock(blockStateFor(e, ctx, cls.id));
    else void remove(e.id);
  }

  function pinOverlay(day: DayIndex, period: number): GridOverlay | null {
    const time = periodsFor(template, day).find((p) => p.period === period);
    if (!pin.names || !time) return null;
    return pinOverlayCell({
      cell: pin.cellAt(day, period),
      day,
      n: period,
      time: `${time.start}–${time.end}`,
      ctx,
      lang,
      t,
      tc,
      names: pin.names,
      progress: pin.progress,
      slotMinutes: pin.minutesAt(day, period),
      suggested: pin.isSuggested(day, period),
      group: pinTarget?.groupKey !== undefined,
      entryView: (e) => classCellView(e, ctx, lang, t, plan),
    });
  }

  function moveOverlay(day: DayIndex, period: number): GridOverlay | null {
    const time = periodsFor(template, day).find((p) => p.period === period);
    const e = entryAt(day, period);
    if (!time) return null;
    return moveOverlayCell({
      move,
      day,
      n: period,
      time: `${time.start}–${time.end}`,
      inSlot: e ? [e] : [],
      ctx,
      lang,
      t,
      tc,
      nameOf,
      base: cls.name,
      entryView: (x) => classCellView(x, ctx, lang, t, plan),
    });
  }
  const overlay = move.source ? moveOverlay : pinTarget ? pinOverlay : undefined;
  const movingView = move.source && classCellView(move.source.entry, ctx, lang, t, plan);

  function pinFromList(item: PlanItem) {
    move.stop();
    move.dismiss();
    pinOrigin.current = { key: planKey(item) };
    if (item.kind === 'group') {
      const spec = latestGroupSpec({ ctx, entries, classId: cls.id, groupKey: item.key });
      if (spec && groupSpecIsCurrent({ ctx, classId: cls.id, spec })) {
        pin.start(spec);
        return;
      }
      if (pinTarget) stopPin();
      setAssign({ slot: null, groupKey: item.key });
      return;
    }
    if (pinTarget) stopPin();
    setAssign({ slot: null, subjectId: item.subjectId });
  }

  const activePlanItem = pinTarget
    ? plan.find((p) => (p.kind === 'group' ? p.key === pinTarget.groupKey : pinTarget.groupKey === undefined && p.subjectId === pinTarget.lessons[0]?.subjectId))
    : undefined;

  function print() {
    window.open(`${base}/print/class/${cls.id}?year=${encodeURIComponent(yearId)}&auto=1`, '_blank', 'noopener');
  }

  function subjectName(id: string): string {
    const s = ctx.subjects.find((x) => x.id === id);
    return s ? pickName(s, lang) : id;
  }

  async function runFill() {
    if (!fill) return;
    setFill({ ...fill, running: true });
    for (let i = 0; i < fill.drafts.length; i++) {
      const ok = await save(fill.drafts[i]!);
      if (!ok) break;
      setFill((f) => f && { ...f, done: i + 1 });
    }
    setFill(null);
  }

  const canFill = !readOnly && !!classTeacher && fillPlan.skip !== 'not-primary';
  const openFill = () => setFill({ plan: fillPlan, drafts: fillPlan.drafts, done: 0, running: false });
  const clearItems: ActionMenuItem[] =
    !readOnly && classEntries.length > 0
      ? [
          {
            key: 'clear',
            label: t('clearClass.action', { class: cls.name }),
            icon: 'trash',
            tone: 'danger',
            onSelect: () => {
              if (pinTarget) stopPin();
              move.stop();
              move.dismiss();
              setClearing(true);
            },
          },
        ]
      : [];
  const moreItems: ActionMenuItem[] = [
    ...(canFill ? [{ key: 'fill', label: t('phone.fill'), onSelect: openFill }] : []),
    ...(!pending ? [{ key: 'print', label: t('classView.print'), icon: 'print' as const, onSelect: print }] : []),
    ...clearItems,
  ];
  const cellsFor = (d: DayIndex, p: number) => {
    const e = entryAt(d, p);
    return e ? classCellView(e, ctx, lang, t, plan) : null;
  };

  return (
    <div>
      <div className="mb-[18px] flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
          <IconButton icon="chevronLeft" variant="secondary" label={t('classView.prev')} disabled={index <= 0} onClick={() => go(classes[index - 1])} />
          <div className="min-w-0 flex-1 md:w-52 md:flex-none">
            <Select
              aria-label={t('classView.classLabel')}
              value={cls.id}
              onChange={(id) => go(classes.find((c) => c.id === id))}
              className="w-full"
              options={classes.map((c) => ({
                value: c.id,
                label: t('classView.classOption', { grade: gradeNumber(c), name: c.name }),
              }))}
            />
          </div>
          <IconButton icon="chevronRight" variant="secondary" label={t('classView.next')} disabled={index >= classes.length - 1} onClick={() => go(classes[index + 1])} />
          <span className="basis-full text-sm text-ink-muted md:ml-1.5 md:basis-auto">
            {classTeacher ? (
              <>
                {t('classView.classTeacher')} <b className="text-ink">{teacherDisplayName(classTeacher, lang)}</b>
              </>
            ) : (
              t('classView.noClassTeacher')
            )}{' '}
            · {template.name}
            {isPhone && <> · <b className="text-ink">{placedText}</b></>}
          </span>
        </div>
        {isPhone ? (
          <div className="flex w-full items-center gap-2">
            <ModeToggle value={mode} onChange={setMode} />
            <SavingNote on={saving} className="flex-1" />
            {!readOnly &&
              (pending ? <LockedButton>{t('autoFill')}</LockedButton> : <LinkButton size="lg" to={`${base}/timetable/auto-fill`}>{t('autoFill')}</LinkButton>)}
            {moreItems.length > 0 && <ActionMenu label={t('phone.more')} items={moreItems} />}
          </div>
        ) : (
        <div className="flex flex-wrap items-center gap-2">
          <SavingNote on={saving} className="empty:-mr-2" />
          {!readOnly && classTeacher && fillPlan.skip !== 'not-primary' && (
            <Button onClick={() => setFill({ plan: fillPlan, drafts: fillPlan.drafts, done: 0, running: false })}>
              {t('classView.fill')}
            </Button>
          )}
          {!readOnly &&
            (pending ? <LockedButton>{t('autoFill')}</LockedButton> : <LinkButton to={`${base}/timetable/auto-fill`}>{t('autoFill')}</LinkButton>)}
          {!pending && (
            <Button onClick={print}>
              <Icon name="print" size={16} />
              {t('classView.print')}
            </Button>
          )}
          {clearItems.length > 0 && <ActionMenu label={t('phone.more')} items={clearItems} className="h-10! w-10!" />}
        </div>
        )}
      </div>

      {move.source && movingView ? (
        <MoveBar
          title={t('move.lesson', { lesson: nameOf(move.source.entry), who: movingView.sub })}
          detail={t('move.from', { day: tc(`days.long.${move.source.day}`), n: move.source.period })}
          color={movingView.color}
          onCancel={move.stop}
        />
      ) : (
        <PinHeader pin={pin} hint={t('pin.hint')} readOnly={readOnly} hideHint={isPhone && !showHint} />
      )}

      <OutsideTemplateList entries={outside} onDelete={remove} readOnly={readOnly} />

      {isPhone && mode === 'day' ? (
        <>
          <DayPicker value={day} onChange={setDay} stat={dayStat} open={move.source ? move.openOn : undefined} />
          <PinSection pin={pin} move={move} teacher={pin.names?.teacher ?? ''}>
            <DayView
              rows={rows}
              day={day}
              cellsFor={cellsFor}
              onSelect={(d, period) => setSelected({ day: d, period })}
              onActivate={onActivate}
              onClear={onClear}
              readOnly={readOnly}
              overlay={overlay}
            />
          </PinSection>
        </>
      ) : null}

      {!(isPhone && mode === 'day') && (
      <div className="flex flex-wrap items-start gap-5">
        <PinSection pin={pin} move={move} teacher={pin.names?.teacher ?? ''} className="flex-[999_1_620px]">
          <TimetableGrid
            rows={rows}
            cellsFor={cellsFor}
            selected={selected}
            onSelect={(day, period) => setSelected({ day, period })}
            onActivate={onActivate}
            onClear={onClear}
            readOnly={readOnly}
            overlay={overlay}
          />
        </PinSection>
        {!isPhone && (
        <div className="flex min-w-[280px] max-w-[360px] flex-[1_1_300px] flex-col gap-4">
          <SubjectProgress
            cls={cls}
            entries={entries}
            {...(readOnly
              ? {}
              : {
                  onPin: pinFromList,
                  onStop: stopPin,
                  ...(activePlanItem ? { activeKey: planKey(activePlanItem) } : {}),
                })}
          />
        </div>
        )}
      </div>
      )}

      {isPhone && (
        <details className="group mt-4 rounded-[14px] border border-line bg-white">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-[14px] px-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
            <b className="flex-1 text-[15px]">{t('progress.title', { class: cls.name })}</b>
            <span className="text-[13px] text-ink-muted">{placedText}</span>
            <Icon name="chevronDown" size={16} className="text-ink-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-line-soft px-4 py-3">
            <SubjectProgress
              cls={cls}
              entries={entries}
              headless
              {...(readOnly
                ? {}
                : {
                    onPin: pinFromList,
                    onStop: stopPin,
                    ...(activePlanItem ? { activeKey: planKey(activePlanItem) } : {}),
                  })}
            />
          </div>
        </details>
      )}

      {assign && (
        <AssignPicker
          classId={cls.id}
          slot={assign.slot}
          {...(assign.subjectId ? { subjectId: assign.subjectId } : {})}
          {...(assign.groupKey ? { groupKey: assign.groupKey } : {})}
          entries={entries}
          onClose={() => setAssign(null)}
          onSave={save}
          onPin={pin.start}
          onCombine={(subjectId) => {
            const at = assign.slot;
            setAssign(null);
            if (at) setBlock({ baseClassId: cls.id, day: at.day, period: at.period, mode: { kind: 'combined', subjectId } });
          }}
        />
      )}

      {picker && (
        <SlotPicker
          open
          onClose={() => setPicker(null)}
          classId={cls.id}
          day={picker.day}
          period={picker.period}
          entries={entries}
          editing={picker.editing}
          onSave={save}
          onClear={remove}
          onMove={() => {
            setPicker(null);
            startMove(picker.editing);
          }}
          onGroup={(item) => {
            setPicker(null);
            setBlock({ baseClassId: cls.id, day: picker.day, period: picker.period, mode: { kind: 'group', item }, entry: picker.editing });
          }}
          onCombine={(subjectId) => {
            setPicker(null);
            setBlock({ baseClassId: cls.id, day: picker.day, period: picker.period, mode: { kind: 'combined', subjectId }, entry: picker.editing });
          }}
        />
      )}

      {block && <BlockEditor key={blockKey(block)} open onClose={() => setBlock(null)} entries={entries} onSave={save} onRemove={remove} onMove={(e) => { setBlock(null); startMove(e); }} {...block} />}

      {clearing && <ClearClassModal cls={cls} entries={classEntries} onClose={() => setClearing(false)} onSave={save} onRemove={remove} />}

      {fill && classTeacher && (
        <Modal
          open
          title={t('fill.title')}
          onClose={() => !fill.running && setFill(null)}
          width={480}
          footer={
            <>
              <Button disabled={fill.running} onClick={() => setFill(null)}>
                {t('fill.cancel')}
              </Button>
              <Button variant="primary" disabled={fill.running || fill.drafts.length === 0} onClick={runFill}>
                {fill.running ? t('fill.running', { done: fill.done, count: fill.drafts.length }) : t('fill.confirm', { count: fill.drafts.length })}
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-soft">
            {fill.drafts.length > 0
              ? t('fill.body', { count: fill.drafts.length, teacher: teacherDisplayName(classTeacher, lang) })
              : t(`fill.skip.${fill.plan.skip ?? 'no-room'}`, {
                  teacher: teacherDisplayName(classTeacher, lang),
                  subjects: fill.plan.subjectIds.map(subjectName).join(', '),
                })}
          </p>
        </Modal>
      )}
      <PinSpacer active={!!pin.target || !!move.source} />
    </div>
  );
}
