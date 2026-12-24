// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { pickName, teacherDisplayName, teacherLoad, type Entry, type Lang, type SchoolContext, type Teacher, type TransferTeacherRes, type TransferYear } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { Combobox } from '../../ui/Combobox';
import { FormError } from '../../ui/FormError';
import { LoadingState } from '../../ui/LoadingState';
import { Modal } from '../../ui/Modal';
import { RadioGroup } from '../../ui/RadioGroup';
import { useToast } from '../../ui/Toast';
import { toApiError } from '../../lib/callable';
import { classNames } from '../timetable/labels';
import { transferError } from './accountErrors';
import * as api from './api';
import { StaffIdMoves } from './StaffIdMoves';
import { usePreview } from './usePreview';

type Who = 'later' | 'other';

export interface TransferModalProps {
  ctx: SchoolContext;
  entries: Entry[];
  teacher: Teacher;
  /** The admin is removing their own teacher record. */
  self: boolean;
  published: boolean;
  onRemoved: () => void;
  onClose: () => void;
}

export function TransferModal({ ctx, entries, teacher, self, published, onRemoved, onClose }: TransferModalProps) {
  const { t, i18n } = useTranslation('teachers');
  const lang = i18n.language as Lang;
  const toast = useToast();
  const sid = ctx.school.id;
  const [who, setWho] = useState<Who>('later');
  const [picked, setPicked] = useState<Teacher | undefined>();
  const [moveIds, setMoveIds] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const to = who === 'other' ? picked : undefined;
  const preview = usePreview<TransferTeacherRes>(to?.id ?? '', () => api.checkTransfer(sid, teacher.id, to?.id ?? null));
  const plan = preview.data;
  const name = teacherDisplayName(teacher, lang);
  const withLessons = plan?.years.filter((y) => y.lessons > 0) ?? [];
  const lessons = withLessons[0]?.lessons ?? 0;
  const ownClasses = classNames(ctx, plan?.classes.map((c) => c.classId) ?? []);
  const hasClass = ownClasses !== '';
  const missing = who === 'other' && !to;
  const error = preview.error ? transferError(preview.error, t) : saveError;

  const question = lessons === 0 ? t('transfer.whoClass', { classes: ownClasses }) : hasClass ? t('transfer.whoBoth', { count: lessons, classes: ownClasses }) : t('transfer.who', { count: lessons });
  const subtitle = [teacher.staffId, lessons > 0 && t('transfer.lessons', { count: lessons }), hasClass && t('transfer.classTeacher', { classes: ownClasses })].filter(Boolean).join(' · ');
  const option = (label: string, hint: string) => (
    <span className="block">
      <span className="block leading-[18px]">{label}</span>
      <span className="block text-xs text-ink-muted">{hint}</span>
    </span>
  );

  async function confirm() {
    setSubmitted(true);
    if (missing || saving || preview.loading || !plan) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.transferTeacher(sid, teacher.id, to?.id ?? null, moveIds && !!plan.staffIds?.length, plan.checked);
      toast.show(t(published ? 'transfer.removedPublish' : 'transfer.removed', { name }), 'success');
      onRemoved();
      onClose();
    } catch (err) {
      setSaveError(transferError(err, t));
      if (toApiError(err).code === 'stale') preview.reload();
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      width={560}
      title={t('transfer.title', { name })}
      subtitle={subtitle}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t('modal.cancel')}
          </Button>
          <Button variant="dangerSolid" onClick={() => void confirm()} disabled={preview.loading || !!preview.error || !plan} loading={saving} loadingLabel={t('transfer.removing')}>
            {t('transfer.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {!plan && preview.loading && <LoadingState />}
        {plan && (lessons > 0 || hasClass) && (
          <div>
            <RadioGroup<Who>
              name="transfer-who"
              label={question}
              value={who}
              onChange={(v) => {
                setWho(v);
                setSubmitted(false);
                setSaveError(null);
              }}
              className="[&_label]:items-start"
              options={[
                { value: 'later', label: option(t('transfer.later'), t(lessons > 0 ? 'transfer.laterHint' : 'transfer.laterClassHint')), disabled: saving },
                { value: 'other', label: option(t('transfer.other'), t('transfer.otherHint')), disabled: saving },
              ]}
            />
            {who === 'other' && (
              <div className="ml-7 mt-2.5">
                <span id="transfer-to" className="sr-only">
                  {t('transfer.pickLabel')}
                </span>
                <Combobox<Teacher>
                  aria-labelledby="transfer-to"
                  items={ctx.teachers.filter((x) => x.id !== teacher.id).sort((a, b) => a.staffId.localeCompare(b.staffId))}
                  getKey={(x) => x.id}
                  getLabel={(x) => `${teacherDisplayName(x, lang)} · ${x.staffId}`}
                  renderItem={(x) => (
                    <span className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="min-w-0 truncate">{`${teacherDisplayName(x, lang)} · ${x.staffId}`}</span>
                      <span className="ml-auto shrink-0 text-xs text-ink-muted">{t('transfer.lessons', { count: teacherLoad(x.id, entries, ctx).entries })}</span>
                    </span>
                  )}
                  value={to}
                  onChange={(x) => {
                    setPicked(x);
                    setSaveError(null);
                  }}
                  placeholder={t('transfer.pick')}
                  searchPlaceholder={t('page.search')}
                  disabled={saving}
                  aria-invalid={submitted && missing}
                />
                {submitted && missing && (
                  <FormError size="field" className="mt-1.5">
                    {t('transfer.pickError')}
                  </FormError>
                )}
                {to && preview.loading && (
                  <p role="status" className="m-0 mt-2.5 text-[13px] text-ink-soft">
                    {t('busy.working', { ns: 'common' })}
                  </p>
                )}
                {to && !preview.loading && !preview.error && <Gains plan={plan} years={withLessons} teacher={to} ctx={ctx} />}
              </div>
            )}
            {who === 'later' && lessons > 0 && (
              <Alert tone="info" className="mt-3.5">
                <p className="m-0 font-normal">{t('transfer.reliefNote')}</p>
              </Alert>
            )}
            {to && !preview.loading && !preview.error && <Problems plan={plan} years={withLessons} teacher={to} ctx={ctx} />}
          </div>
        )}
        {plan?.staffIds && plan.staffIds.length > 0 && (
          <div>
            <Checkbox checked={moveIds} onChange={setMoveIds} disabled={saving} label={t('staffIds.moveUp')} hint={t('transfer.moveHint', { id: teacher.staffId })} />
            {moveIds && (
              <div className="ml-7 mt-2.5">
                <StaffIdMoves moves={plan.staffIds} teachers={ctx.teachers} />
              </div>
            )}
          </div>
        )}
        <p className="m-0 text-[13px] text-ink-soft">{t(published ? 'transfer.notePublish' : 'transfer.note')}</p>
        {self && <p className="m-0 text-sm font-semibold text-danger">{t('unlink.selfBody')}</p>}
        <FormError>{error}</FormError>
      </div>
    </Modal>
  );
}

interface ResultProps {
  plan: TransferTeacherRes;
  years: TransferYear[];
  teacher: Teacher;
  ctx: SchoolContext;
}

const yearPrefix = (years: TransferYear[], y: TransferYear): string => (years.length > 1 ? `${y.label}: ` : '');

function Gains({ plan, years, teacher, ctx }: ResultProps) {
  const { t, i18n } = useTranslation('teachers');
  const name = teacherDisplayName(teacher, i18n.language as Lang);
  const got = plan.classes.filter((c) => c.teacherId !== null).map((c) => c.classId);
  const classes = classNames(ctx, got);
  const [first, ...rest] = years;
  return (
    <div role="status" className="mt-2.5 text-sm text-ink">
      {first ? (
        <p className="m-0">{yearPrefix(years, first) + t(got.length > 0 ? 'transfer.getsBoth' : 'transfer.gets', { count: first.moved, name, classes })}</p>
      ) : (
        got.length > 0 && <p className="m-0">{t('transfer.getsClass', { name, classes })}</p>
      )}
      {rest.map((y) => (
        <p key={y.yearId} className="m-0 mt-1">
          {yearPrefix(years, y) + t('transfer.gets', { count: y.moved, name })}
        </p>
      ))}
    </div>
  );
}

function Problems({ plan, years, teacher, ctx }: ResultProps) {
  const { t, i18n } = useTranslation('teachers');
  const lang = i18n.language as Lang;
  const name = teacherDisplayName(teacher, lang);
  const subject = (id: string) => {
    const s = ctx.subjects.find((x) => x.id === id);
    return s ? pickName(s, lang) : id;
  };
  const either = (items: string[]) => new Intl.ListFormat(lang, { type: 'disjunction' }).format(items);
  const day = (d: number) => t(`days.long.${d}`, { ns: 'common' });
  const subjects = [...new Set(years.flatMap((y) => y.subjectIds))].map(subject);
  const grades = [...new Set(years.flatMap((y) => y.grades))].sort((a, b) => a - b).map(String);
  const left = plan.classes.filter((c) => c.teacherId === null).map((c) => c.classId);
  const ownClass = classNames(ctx, ctx.classes.filter((c) => c.classTeacherId === teacher.id).map((c) => c.id));

  const lines = [
    ...years.flatMap((y) => y.overLimit.map((o) => yearPrefix(years, y) + t('transfer.overLimit', { name, day: day(o.day), load: o.load, max: o.max }))),
    ...(subjects.length > 0 ? [t('transfer.notSubject', { name, subjects: either(subjects) })] : []),
    ...(grades.length > 0 ? [t('transfer.notGrade', { name, grades: either(grades) })] : []),
    ...(left.length > 0 && ownClass ? [t('transfer.classLeft', { name, classes: classNames(ctx, left), own: ownClass })] : []),
  ];
  const busy = years.filter((y) => y.busy.length > 0);
  if (busy.length + lines.length === 0) return null;
  return (
    <Alert tone="warning" className="mt-3.5 space-y-1.5">
      {busy.map((y) => (
        <div key={y.yearId}>
          <p className="m-0">{yearPrefix(years, y) + t('transfer.busy', { count: y.busy.length, name })}</p>
          <ul className="m-0 mt-1 list-disc pl-5 font-normal">
            {y.busy.map((b) => (
              <li key={`${b.day}-${b.period}-${b.classIds.join()}`}>
                {t('transfer.busySlot', { day: day(b.day), period: b.period, classes: classNames(ctx, b.classIds), subject: subject(b.subjectId) })}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {lines.map((line) => (
        <p key={line} className="m-0">
          {line}
        </p>
      ))}
    </Alert>
  );
}
