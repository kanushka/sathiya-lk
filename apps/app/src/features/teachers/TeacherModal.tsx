// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { defaultPrimaryGrades, formatStaffId, isValidStaffId, nextStaffNumber, normalizeTeacher, pickName, splitTitle, suggestTeacherCode, TEACHER_CODE_RE, TEACHER_TITLE_LABELS, TEACHER_TITLES, teacherCode, teacherDisplayName, type Lang, type Teacher, type TeacherTitle } from '@sathiya/core';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useReadOnly } from '../../ui/AdminLayout';
import { useHeldWhile } from '../../lib/useHeldWhile';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { ToggleChip } from '../../ui/Chip';
import { Field, inputClass } from '../../ui/Field';
import { FormError } from '../../ui/FormError';
import { Modal } from '../../ui/Modal';
import { NameFields } from '../../ui/NameFields';
import { MultiSelect } from '../../ui/MultiSelect';
import { Select } from '../../ui/Select';
import { useToast } from '../../ui/Toast';
import { useSchool } from '../../app/SchoolProvider';
import { isSchoolDisabled } from '../../lib/callable';
import * as api from './api';

export interface TeacherModalProps {
  teacher?: Teacher;
  onClose: () => void;
  /** Extra controls at the start of the footer, such as a ⋯ menu on phones. */
  footerStart?: ReactNode;
}

interface Form {
  staffId: string;
  code: string;
  title: TeacherTitle | '';
  name: string;
  nameSi: string;
  isPrimary: boolean;
  subjectIds: string[];
  grades: number[];
  maxPerDay: string;
  minPerWeek: string;
  phone: string;
  email: string;
}

function initialName(raw: Teacher | undefined): { title: TeacherTitle | ''; name: string } {
  if (!raw) return { title: '', name: '' };
  const teacher = normalizeTeacher(raw);
  const split = splitTitle(teacher.name);
  if (teacher.title) return { title: teacher.title, name: split.title === teacher.title ? split.name : teacher.name };
  return { title: split.title ?? '', name: split.name };
}

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function TeacherModal({ teacher, onClose, footerStart }: TeacherModalProps) {
  const { t, i18n } = useTranslation('teachers');
  const lang = i18n.language as Lang;
  const { school, teachers: live, subjects } = useSchool();
  const [saving, setSaving] = useState(false);
  const teachers = useHeldWhile(live, saving);
  const readOnly = useReadOnly();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => ({
    staffId: teacher?.staffId ?? formatStaffId(school.staffPrefix, nextStaffNumber(teachers.map((x) => x.staffId), school.staffPrefix)),
    code: teacher ? teacherCode({ code: teacher.code, name: initialName(teacher).name }) : '',
    ...initialName(teacher),
    nameSi: teacher?.nameSi ?? '',
    isPrimary: teacher?.isPrimary ?? false,
    subjectIds: (teacher?.subjectIds ?? []).filter((id) => subjects.some((s) => s.id === id)),
    grades: teacher?.grades ?? [],
    maxPerDay: String(teacher?.maxPerDay ?? 7),
    minPerWeek: teacher?.minPerWeek === undefined ? '' : String(teacher.minPerWeek),
    phone: teacher?.phone ?? '',
    email: teacher?.email ?? '',
  }));
  const [openCode] = useState(form.code);
  const [codeTouched, setCodeTouched] = useState(!!teacher?.code);
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const locked = readOnly;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const maxPerDay = Number(form.maxPerDay);
  const minPerWeek = form.minPerWeek.trim() === '' ? undefined : Number(form.minPerWeek);
  const minPerWeekCap = Number.isInteger(maxPerDay) ? maxPerDay * 5 : 50;
  const code = form.code.trim().toUpperCase();
  const derived = suggestTeacherCode(form.name);
  const effectiveCode = code || derived;
  const codeOwner =
    effectiveCode !== openCode || !teacher
      ? teachers.find((x) => x.id !== teacher?.id && teacherCode(x).toUpperCase() === effectiveCode)
      : undefined;
  const codeError =
    code && !TEACHER_CODE_RE.test(code)
      ? t('modal.errors.codeFormat')
      : !effectiveCode
        ? t('modal.errors.codeRequired')
        : codeOwner
          ? t('modal.errors.codeTaken', { name: teacherDisplayName(codeOwner, lang) })
          : null;
  const errors = {
    name: form.name.trim() || form.nameSi.trim() ? null : t('common:names.missing'),
    staffId: teacher
      ? null
      : !isValidStaffId(school.staffPrefix, form.staffId)
        ? t('modal.errors.staffId', { example: formatStaffId(school.staffPrefix, 24) })
        : teachers.some((x) => x.staffId === form.staffId)
          ? t('modal.errors.staffIdTaken')
          : null,
    code: codeError,
    maxPerDay: Number.isInteger(maxPerDay) && maxPerDay >= 1 && maxPerDay <= 10 ? null : t('modal.errors.maxPerDay'),
    minPerWeek:
      minPerWeek === undefined || (Number.isInteger(minPerWeek) && minPerWeek >= 0 && minPerWeek <= minPerWeekCap)
        ? null
        : t('modal.errors.minPerWeek', { max: minPerWeekCap }),
  };
  const valid = Object.values(errors).every((e) => e === null);
  const show = (key: keyof typeof errors) => (submitted ? errors[key] : null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!valid || saving) return;
    const input: api.TeacherInput = {
      staffId: form.staffId,
      ...(code && (!teacher || teacher.code || code !== derived) ? { code } : {}),
      ...(form.title ? { title: form.title } : {}),
      name: form.name.trim(),
      ...(form.nameSi.trim() ? { nameSi: form.nameSi.trim() } : {}),
      isPrimary: form.isPrimary,
      subjectIds: form.isPrimary ? [] : form.subjectIds,
      grades: [...form.grades].sort((a, b) => a - b),
      maxPerDay,
      ...(minPerWeek !== undefined ? { minPerWeek } : {}),
      ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
      ...(form.email.trim() ? { email: form.email.trim() } : {}),
    };
    setSaving(true);
    setSaveError(null);
    try {
      if (teacher) {
        await api.updateTeacher(school.id, teacher.id, input);
        toast.show(t('modal.saved'), 'success');
      } else {
        await api.createTeacher(school.id, input);
        toast.show(t('modal.added'), 'success');
      }
      onClose();
    } catch (err) {
      setSaveError(t(isSchoolDisabled(err) ? 'shell:suspended.writeBlocked' : 'modal.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      width={640}
      title={teacher ? t('modal.titleEdit') : t('modal.titleAdd')}
      subtitle={teacher ? `${teacherDisplayName(teacher, lang)} · ${teacher.staffId}` : undefined}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          {footerStart && <div className="mr-auto">{footerStart}</div>}
          {saveError && (
            <FormError className={footerStart ? 'basis-full' : 'mr-auto'}>{saveError}</FormError>
          )}
          <Button onClick={onClose} disabled={saving}>{t('modal.cancel')}</Button>
          {!readOnly && (
            <Button variant="primary" type="submit" form="teacher-form" loading={saving} loadingLabel={t('modal.saving')}>
              {t('modal.save')}
            </Button>
          )}
        </>
      }
    >
      <form id="teacher-form" onSubmit={save} noValidate className="flex flex-col gap-4">
        <fieldset disabled={locked} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[140px_140px_140px]">
            <Field label={t('modal.staffId')} error={show('staffId')}>
              <input
                className={inputClass}
                value={form.staffId}
                disabled={locked || !!teacher}
                onChange={(e) => set('staffId', e.target.value.toUpperCase())}
              />
            </Field>
            <Field label={t('modal.code')} hint={t('modal.codeHint')} error={show('code')}>
              <input
                className={inputClass}
                value={form.code}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setCodeTouched(v !== '');
                  set('code', v);
                }}
              />
            </Field>
            <Field label={t('modal.title')}>
              <Select
                value={form.title}
                onChange={(v) => set('title', v)}
                options={[
                  { value: '', label: t('modal.noTitle') },
                  ...TEACHER_TITLES.map((x) => ({ value: x, label: TEACHER_TITLE_LABELS[lang === 'si' ? 'si' : 'en'][x] })),
                ]}
              />
            </Field>
          </div>
          <NameFields
            enLabel={t('modal.nameEn')}
            siLabel={t('modal.nameSi')}
            en={form.name}
            si={form.nameSi}
            onEn={(v) => setForm((f) => ({ ...f, name: v, ...(codeTouched ? {} : { code: suggestTeacherCode(v) }) }))}
            onSi={(v) => set('nameSi', v)}
            missing={!!show('name')}
            enPlaceholder={t('modal.namePlaceholderEn')}
            siPlaceholder={t('modal.namePlaceholderSi')}
            hint={t('modal.nameHint')}
            siFirst={school.medium?.includes('si')}
          />
          <div className="rounded-lg border border-line bg-surface p-3">
            <Checkbox
              checked={form.isPrimary}
              onChange={(v) => setForm((f) => ({ ...f, isPrimary: v, grades: v && f.grades.length === 0 ? defaultPrimaryGrades(school.grades) : f.grades }))}
              disabled={locked}
              label={t('modal.primary')}
              hint={t('modal.primaryHint')}
            />
          </div>
          {!form.isPrimary && (
            <Field label={t('modal.subjects')}>
              <MultiSelect
                value={form.subjectIds}
                onChange={(v) => set('subjectIds', v)}
                placeholder={t('modal.subjectsPlaceholder')}
                maxChips={Infinity}
                disabled={locked}
                wrap
                options={subjects.map((s) => ({ value: s.id, label: pickName(s, lang) }))}
              />
            </Field>
          )}
          <div role="group" aria-labelledby="teacher-grades">
            <p id="teacher-grades" className="mb-1.5 text-[13px] font-semibold text-ink-soft">
              {t('modal.grades')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[...school.grades].sort((a, b) => a - b).map((g) => (
                <ToggleChip
                  key={g}
                  pressed={form.grades.includes(g)}
                  onToggle={() => set('grades', toggle(form.grades, g))}
                  className="min-w-9"
                >
                  {g}
                </ToggleChip>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('modal.maxPerDay')} error={show('maxPerDay')}>
              <input
                type="number"
                min={1}
                max={10}
                className={inputClass}
                value={form.maxPerDay}
                onChange={(e) => set('maxPerDay', e.target.value)}
              />
            </Field>
            <Field label={t('modal.minPerWeek')} error={show('minPerWeek')}>
              <input
                type="number"
                min={0}
                max={minPerWeekCap}
                className={inputClass}
                value={form.minPerWeek}
                onChange={(e) => set('minPerWeek', e.target.value)}
              />
            </Field>
            <Field label={t('modal.phone')}>
              <input type="tel" className={inputClass} value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label={t('modal.email')}>
              <input type="email" className={inputClass} value={form.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
