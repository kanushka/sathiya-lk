// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { pickName, teacherDisplayName, type ClassTeacherChange, type ClassTeacherSummary, type Lang, type SchoolContext } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';

export interface ClassTeacherModalProps {
  ctx: SchoolContext;
  changes: ClassTeacherChange[];
  summary: ClassTeacherSummary;
  onConfirm: () => Promise<boolean>;
  onClose: () => void;
}

export function ClassTeacherModal({ ctx, changes, summary, onConfirm, onClose }: ClassTeacherModalProps) {
  const { t, i18n } = useTranslation('grades');
  const lang = i18n.language as Lang;
  const [saving, setSaving] = useState(false);
  const className = (id: string) => ctx.classes.find((c) => c.id === id)?.name ?? id;
  const gradeNumber = (classId: string) => ctx.grades.find((g) => g.id === ctx.classes.find((c) => c.id === classId)?.gradeId)?.number ?? '';
  const teacherName = (id: string | null) => {
    if (id === null) return t('classes.noTeacher');
    const x = ctx.teachers.find((tt) => tt.id === id);
    return x ? teacherDisplayName(x, lang) : id;
  };
  const subjectName = (id: string) => {
    const s = ctx.subjects.find((x) => x.id === id);
    return s ? pickName(s, lang) : id;
  };

  const [first, second] = changes;
  const action = first && second && first.from !== null ? 'swap' : first?.to === null ? 'remove' : 'change';
  const busy = summary.classes.filter((c) => c.busy.length > 0);
  const wrongGrade = summary.classes.filter((c) => c.wrongGrade);

  async function confirm() {
    if (saving) return;
    setSaving(true);
    if (await onConfirm()) onClose();
    else setSaving(false);
  }

  return (
    <Modal
      open
      width={560}
      title={t(`classTeacher.title.${action}`, { class: first ? className(first.classId) : '', other: second ? className(second.classId) : '' })}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t('classTeacher.cancel')}
          </Button>
          <Button variant="primary" onClick={() => void confirm()} loading={saving} loadingLabel={t('busy.saving', { ns: 'common' })}>
            {t(`classTeacher.confirm.${action}`)}
          </Button>
        </>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {summary.classes.map((c) => (
          <li key={c.classId} className="rounded-xl border border-line-soft p-3.5">
            <strong className="block text-base text-ink">{className(c.classId)}</strong>
            <p className="m-0 mt-1 text-sm text-ink-soft">{t('classTeacher.from', { teacher: teacherName(c.from) })}</p>
            <p className="m-0 text-sm font-semibold text-ink">{t('classTeacher.to', { teacher: teacherName(c.to) })}</p>
            {c.assigned > 0 && <p className="m-0 mt-2 text-sm text-ink">{t('classTeacher.assigned', { count: c.assigned, teacher: teacherName(c.to) })}</p>}
            {c.unassigned > 0 && <p className="m-0 mt-2 text-sm text-ink">{t('classTeacher.unassigned', { count: c.unassigned })}</p>}
            {c.others > 0 && <p className="m-0 mt-1 text-sm text-ink-soft">{t('classTeacher.others', { count: c.others })}</p>}
          </li>
        ))}
      </ul>
      {(busy.length > 0 || wrongGrade.length > 0 || summary.overLimit.length > 0) && (
        <Alert tone="warning" className="mt-4">
          {busy.map((c) => (
            <div key={c.classId}>
              <p className="m-0">{t('classTeacher.busy', { count: c.busy.length, class: className(c.classId), teacher: teacherName(c.to) })}</p>
              <ul className="m-0 mt-1 list-disc pl-5 font-normal">
                {c.busy.map((b) => (
                  <li key={`${b.day}-${b.period}`}>
                    {t('classTeacher.busySlot', {
                      day: t(`days.long.${b.day}`, { ns: 'common' }),
                      period: t('periods.periodN', { ns: 'common', n: b.period }),
                      subject: subjectName(b.subjectId),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {wrongGrade.map((c) => (
            <p key={c.classId} className="m-0 mt-1">
              {t('classTeacher.wrongGrade', { teacher: teacherName(c.to), n: gradeNumber(c.classId) })}
            </p>
          ))}
          {summary.overLimit.map((o) => (
            <p key={`${o.teacherId}-${o.day}`} className="m-0 mt-1">
              {t('classTeacher.overLimit', { teacher: teacherName(o.teacherId), day: t(`days.long.${o.day}`, { ns: 'common' }), load: o.load, max: o.max })}
            </p>
          ))}
        </Alert>
      )}
      <p className="m-0 mt-3 text-[13px] text-ink-soft">{t('classTeacher.note')}</p>
    </Modal>
  );
}
