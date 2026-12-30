// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { classTeacherChangeIsQuiet, classTemplateChangeIsQuiet, isClassTeacherLed, matchSuggestion, staffingFor, suggestDefaults, suggestedPlan, teacherDisplayName, templateForNewClass, type ClassTeacherChange, type ClassTeacherSummary, type Grade, type Lang, type PeriodTemplate, type PlanItem, type SchoolClass, type SetClassTemplateRes } from '@sathiya/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSchool, useYear } from '../../app/SchoolProvider';
import { useReadOnly } from '../../ui/AdminLayout';
import { ActionMenu } from '../../ui/ActionMenu';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { LinkButton } from '../../ui/LinkButton';
import { LoadingState } from '../../ui/LoadingState';
import { PageHeader } from '../../ui/PageHeader';
import { PHONE_QUERY, useMediaQuery } from '../../ui/PhoneNotice';
import { useAdminBase } from '../timetable/paths';
import { toApiError } from '../../lib/callable';
import { useToast } from '../../ui/Toast';
import { DeleteSetupModal } from '../teachers/DeleteSetupModal';
import * as api from './api';
import { AddGradeModal } from './AddGradeModal';
import { ClassCard } from './ClassCard';
import { ClassPlanModal } from './ClassPlanModal';
import { ClassTeacherModal } from './ClassTeacherModal';
import { ClassTemplateModal } from './ClassTemplateModal';
import { CopyPlanModal } from './CopyPlanModal';
import { nextClassName, planCapacity, planIssues } from './planModel';
import { PlanEditor } from './PlanEditor';
import { StaffingCard } from './StaffingCard';
import { SuggestPlanModal } from './SuggestPlanModal';

type Dialog = { kind: 'addGrade' } | { kind: 'copyPlan' } | { kind: 'suggest'; grade: Grade; yearLabel: string; template: PeriodTemplate } | { kind: 'deleteGrade' } | { kind: 'plan'; cls: SchoolClass } | { kind: 'delete'; cls: SchoolClass } | { kind: 'classTeacher'; changes: ClassTeacherChange[]; summary: ClassTeacherSummary } | { kind: 'template'; cls: SchoolClass; templateId: string; summary: SetClassTemplateRes } | null;

export function GradesPage() {
  const { t, i18n } = useTranslation('grades');
  const lang = i18n.language as Lang;
  const school = useSchool();
  const { years, yearId } = useYear();
  const readOnly = useReadOnly();
  const base = useAdminBase();
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [teacherBusy, setTeacherBusy] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);

  const sid = school.school.id;
  const grades = [...school.grades].sort((a, b) => a.number - b.number);
  const grade = grades.find((g) => g.id === selectedId) ?? grades[0];
  const isPhone = useMediaQuery(PHONE_QUERY);
  const railRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!isPhone || !rail || !current) return;
    rail.scrollTo({ left: current.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2, behavior: 'smooth' });
  }, [isPhone, grade?.id]);
  const gradeClasses = grade ? school.classes.filter((c) => c.gradeId === grade.id).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const defaultTemplate = school.templates.find((x) => x.isDefault) ?? school.templates[0];
  const classTemplates = gradeClasses.flatMap((c) => school.templates.filter((x) => x.id === c.templateId));
  const newClassTemplate = grade && templateForNewClass(grade, [], school.templates);
  const capacityTemplates: PeriodTemplate[] = classTemplates.length > 0 ? classTemplates : newClassTemplate ? [newClassTemplate] : [];
  const created = new Set(grades.map((g) => g.number));
  const pool = school.school.grades.length > 0 ? school.school.grades : Array.from({ length: 13 }, (_, i) => i + 1);
  const choices = pool.filter((n) => !created.has(n)).sort((a, b) => a - b);

  async function guard(fn: () => Promise<void>) {
    try {
      await fn();
    } catch {
      toast.show(t('page.saveFailed'), 'error');
    }
  }

  const savePlan = (plan: PlanItem[]) => {
    if (!grade) return;
    const issue = planIssues(plan)[0];
    if (issue) return void toast.show(t(`plan.errors.${issue.issue}`), 'error');
    return guard(() => api.saveGradePlan(sid, grade.id, plan));
  };
  const saveStaffing = (staffing: api.GradeStaffing) => grade && guard(() => api.saveGradeStaffing(sid, grade.id, staffing));

  const addClass = () => {
    const template = grade && templateForNewClass(grade, school.classes, school.templates);
    if (!template) return;
    return guard(async () => {
      await api.addClass(sid, { gradeId: grade.id, name: nextClassName(grade.number, gradeClasses.map((c) => c.name)), templateId: template.id });
      const yearLabel = years.find((y) => y.id === yearId)?.label;
      if (grade.plan.length > 0 || !yearLabel) return;
      const items = suggestedPlan({ grade: grade.number, yearLabel, ...suggestDefaults(school.school.medium) });
      if (!items || matchSuggestion(items, school.subjects).plan.length === 0) return;
      setDialog((open) => open ?? { kind: 'suggest', grade, yearLabel, template });
    });
  };

  function teacherError(err: unknown) {
    const { code } = toApiError(err);
    const key = code === 'stale' ? 'classTeacher.stale' : code === 'busy' ? 'classTeacher.yearBusy' : code === 'school-disabled' ? 'shell:suspended.writeBlocked' : 'page.saveFailed';
    toast.show(t(key), 'error');
  }

  const canSwap = (a: SchoolClass, b: SchoolClass) => isClassTeacherLed(a, school) && isClassTeacherLed(b, school);

  async function changeTeacher(cls: SchoolClass, to: string | null) {
    const from = cls.classTeacherId ?? null;
    if (to === from || teacherBusy) return;
    const owns = to === null ? undefined : school.classes.find((o) => o.id !== cls.id && o.classTeacherId === to);
    const who = school.teachers.find((x) => x.id === to);
    if (owns && !canSwap(cls, owns)) {
      return toast.show(t('classes.teacherTakenError', { teacher: who ? teacherDisplayName(who, lang) : '', class: owns.name }), 'error');
    }
    const changes: ClassTeacherChange[] = [{ classId: cls.id, from, to }, ...(owns ? [{ classId: owns.id, from: to, to: from }] : [])];
    setTeacherBusy(true);
    try {
      if (isClassTeacherLed(cls, school)) {
        const summary = await api.setClassTeachers(sid, changes, true);
        if (owns || !classTeacherChangeIsQuiet(summary)) return setDialog({ kind: 'classTeacher', changes, summary });
      }
      await api.setClassTeachers(sid, changes);
    } catch (err) {
      teacherError(err);
    } finally {
      setTeacherBusy(false);
    }
  }

  function templateError(err: unknown) {
    const { code } = toApiError(err);
    const key =
      code === 'stale' || code === 'template-in-use' ? 'classTemplate.stale' : code === 'busy' ? 'classTemplate.yearBusy' : code === 'school-disabled' ? 'shell:suspended.writeBlocked' : 'page.saveFailed';
    toast.show(t(key), 'error');
  }

  async function changeTemplate(cls: SchoolClass, templateId: string) {
    if (templateId === cls.templateId || templateBusy) return;
    setTemplateBusy(true);
    try {
      const summary = await api.checkClassTemplate(sid, [cls.id], templateId);
      if (!classTemplateChangeIsQuiet(summary)) return setDialog({ kind: 'template', cls, templateId, summary });
      await api.setClassTemplate(sid, [cls.id], templateId, summary.checked);
    } catch (err) {
      templateError(err);
    } finally {
      setTemplateBusy(false);
    }
  }

  const classTeacherName = (c: SchoolClass) => {
    const x = school.teachers.find((tt) => tt.id === c.classTeacherId);
    return x ? teacherDisplayName(x, lang) : t('classes.noTeacher');
  };
  const classSummary = grade
    ? [
        ...gradeClasses.map((c) => `${c.name} · ${t('phone.ct', { name: classTeacherName(c) })}`),
        t(`staffing.modes.${staffingFor(grade, school).mode}`),
      ].join(' · ')
    : '';
  const classesSection = grade && (
            <section className={isPhone ? 'rounded-[14px] border border-line-soft bg-white p-3' : 'mb-5 rounded-[14px] border border-line-soft bg-white p-4 md:p-5'}>
              <div className="mb-3.5 flex items-center justify-between">
                <h3 className="m-0 text-[17px] font-bold">{t('classes.title')}</h3>
                {!readOnly && defaultTemplate && (
                  <Button onClick={() => void addClass()}>
                    {t('classes.add', { name: nextClassName(grade.number, gradeClasses.map((c) => c.name)) })}
                  </Button>
                )}
              </div>
              {!readOnly && !defaultTemplate && (
                <p className="mb-3 flex flex-wrap items-center gap-3 text-sm text-ink-muted">
                  {t('classes.noTemplate')}
                  <LinkButton variant="primary" size="sm" to={`${base}/templates`}>
                    {t('classes.goTemplates')}
                  </LinkButton>
                </p>
              )}
              {gradeClasses.length === 0 ? (
                <p className="text-sm text-ink-muted">{t('classes.empty')}</p>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
                  {gradeClasses.map((c) => (
                    <ClassCard
                      key={c.id}
                      cls={c}
                      classes={school.classes}
                      teachers={school.teachers}
                      templates={school.templates}
                      readOnly={readOnly}
                      teacherBusy={teacherBusy || templateBusy}
                      canSwapWith={(o) => canSwap(c, o)}
                      onTeacher={(id) => void changeTeacher(c, id)}
                      templateBusy={teacherBusy || templateBusy}
                      onTemplate={(id) => void changeTemplate(c, id)}
                      onCustomPlan={() => setDialog({ kind: 'plan', cls: c })}
                      onRemove={() => setDialog({ kind: 'delete', cls: c })}
                    />
                  ))}
                </div>
              )}
            </section>
  );

  const hasGrades = school.loading || grades.length > 0;
  const addGradeButton = !readOnly && choices.length > 0 && (
    <Button variant="primary" onClick={() => setDialog({ kind: 'addGrade' })}>
      {t('rail.addGrade')}
    </Button>
  );

  return (
    <div>
      <PageHeader title={t('page.heading')} actions={(hasGrades && addGradeButton) || undefined} phoneActions={(hasGrades && addGradeButton) || null} />
      <div className="flex flex-col gap-4 md:min-h-[600px] md:flex-row md:gap-6">
      {grades.length > 0 && (
      <nav ref={railRef} aria-label={t('rail.title')} className="-mx-1.5 flex gap-1 overflow-x-auto border-b border-line-soft px-1.5 pb-2 pt-1.5 md:mx-0 md:block md:pt-0 md:w-[150px] md:shrink-0 md:border-b-0 md:border-r md:px-0 md:pb-0 md:pr-2.5">
        <p className="mx-2 mb-2.5 hidden text-[11px] font-bold uppercase tracking-widest text-ink-muted md:block">{t('rail.title')}</p>
        {grades.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-current={g.id === grade?.id ? 'page' : undefined}
            onClick={() => setSelectedId(g.id)}
            className={`flex min-h-11 shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-sm md:min-h-0 md:w-full md:gap-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
              g.id === grade?.id ? 'bg-brand/10 font-bold text-brand' : 'text-ink-soft hover:bg-surface'
            }`}
          >
            {t('rail.grade', { n: g.number })}{' '}
            <span className="text-xs font-medium text-ink-muted">{school.classes.filter((c) => c.gradeId === g.id).length}</span>
          </button>
        ))}
      </nav>
      )}

      <div className="min-w-0 flex-1">
        {school.loading ? (
          <LoadingState />
        ) : !grade ? (
          <EmptyState icon="grades" title={t('page.empty')} body={t('page.emptyBody')} action={addGradeButton || undefined} />
        ) : (
          <>
            <div className={isPhone ? 'mb-3 flex items-center justify-between gap-3' : 'mb-4 flex flex-wrap items-center justify-between gap-3'}>
              <h2 className={isPhone ? 'm-0 text-[17px] font-bold text-ink' : 'm-0 text-xl font-bold text-ink'}>{t('page.title', { n: grade.number })}</h2>
              {!readOnly &&
                (isPhone ? (
                  <ActionMenu
                    variant="ghost"
                    label={t('phone.more')}
                    items={[{ key: 'delete', label: t('page.deleteGrade'), icon: 'trash', tone: 'danger', onSelect: () => setDialog({ kind: 'deleteGrade' }) }]}
                  />
                ) : (
                  <Button variant="danger" size="sm" onClick={() => setDialog({ kind: 'deleteGrade' })}>
                    {t('page.deleteGrade')}
                  </Button>
                ))}
            </div>

            {isPhone ? (
              <details className="group mb-4 rounded-[14px] border border-line-soft bg-white">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-[14px] px-4 py-2.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <b className="block text-[15px]">{t('phone.classesAndStaffing')}</b>
                    <span className="block truncate text-[13px] text-ink-muted">{classSummary}</span>
                  </span>
                  <Icon name="chevronDown" size={16} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="flex flex-col gap-4 border-t border-line-soft p-3">
                  {classesSection}
                  <StaffingCard grade={grade} ctx={school} readOnly={readOnly} onChange={(st) => void saveStaffing(st)} />
                </div>
              </details>
            ) : (
              <>
                {classesSection}
                <StaffingCard grade={grade} ctx={school} readOnly={readOnly} onChange={(st) => void saveStaffing(st)} />
              </>
            )}

            <section className={isPhone ? 'overflow-hidden rounded-[14px] border border-line-soft bg-white' : 'rounded-[14px] border border-line-soft bg-white p-4 md:p-5'}>
              <PlanEditor
                plan={grade.plan}
                capacity={planCapacity(capacityTemplates)}
                subjects={school.subjects}
                readOnly={readOnly}
                compact={isPhone}
                onChange={(p) => void savePlan(p)}
                action={
                  !readOnly &&
                  grades.some((g) => g.id !== grade.id && g.plan.length > 0) && (
                    <Button size="sm" onClick={() => setDialog({ kind: 'copyPlan' })}>
                      <Icon name="copy" size={16} />
                      {t('copyPlan.button')}
                    </Button>
                  )
                }
              />
            </section>
          </>
        )}
        </div>
      </div>

      {dialog?.kind === 'addGrade' && (
        <AddGradeModal choices={choices} onAdd={(n) => guard(() => api.addGrade(sid, n))} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'copyPlan' && grade && (
        <CopyPlanModal
          target={grade}
          grades={grades}
          subjects={school.subjects}
          onCopy={async (source, targets) => {
            const issue = planIssues(source.plan)[0];
            if (issue) {
              toast.show(t(`plan.errors.${issue.issue}`), 'error');
              return false;
            }
            try {
              await api.copyGradePlan(sid, source.plan, targets.map((g) => g.id));
            } catch {
              toast.show(t('page.saveFailed'), 'error');
              return false;
            }
            toast.show(t('copyPlan.done', { grades: targets.map((g) => t('rail.grade', { n: g.number })).join(', ') }), 'success');
            return true;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'suggest' && (
        <SuggestPlanModal
          grade={dialog.grade}
          yearLabel={dialog.yearLabel}
          medium={school.school.medium}
          subjects={school.subjects}
          capacity={planCapacity([dialog.template])}
          onUse={async (plan) => {
            try {
              const saved = await api.applySuggestedPlan(sid, dialog.grade.id, plan);
              toast.show(t(saved ? 'suggest.done' : 'suggest.taken', { n: dialog.grade.number }), saved ? 'success' : 'info');
              return true;
            } catch {
              toast.show(t('page.saveFailed'), 'error');
              return false;
            }
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'plan' && grade && (
        <ClassPlanModal
          schoolId={sid}
          cls={dialog.cls}
          grade={grade}
          template={school.templates.find((x) => x.id === dialog.cls.templateId) ?? defaultTemplate!}
          subjects={school.subjects}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'classTeacher' && (
        <ClassTeacherModal
          ctx={school}
          changes={dialog.changes}
          summary={dialog.summary}
          onConfirm={async () => {
            try {
              await api.setClassTeachers(sid, dialog.changes);
            } catch (err) {
              teacherError(err);
              return false;
            }
            toast.show(t('classTeacher.saved'), 'success');
            return true;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'template' && (
        <ClassTemplateModal
          ctx={school}
          cls={dialog.cls}
          templateId={dialog.templateId}
          summary={dialog.summary}
          onCheck={async (ids) => {
            try {
              return await api.checkClassTemplate(sid, ids, dialog.templateId);
            } catch (err) {
              templateError(err);
              return null;
            }
          }}
          onConfirm={async (ids, checked) => {
            try {
              await api.setClassTemplate(sid, ids, dialog.templateId, checked);
            } catch (err) {
              templateError(err);
              return false;
            }
            const published = years.some((y) => y.id === school.school.activeYearId && y.status === 'published');
            toast.show(t(published ? 'classTemplate.savedPublish' : 'classTemplate.saved'), 'success');
            return true;
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'deleteGrade' && grade && (
        <DeleteSetupModal
          schoolId={sid}
          kind="grade"
          id={grade.id}
          name={t('rail.grade', { n: grade.number })}
          body={
            gradeClasses.length > 0
              ? t('deleteGuard.body.grade', { ns: 'teachers', classes: gradeClasses.map((c) => c.name).join(', ') })
              : t('deleteGuard.body.gradeEmpty', { ns: 'teachers' })
          }
          onDeleted={() => setSelectedId(null)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteSetupModal schoolId={sid} kind="class" id={dialog.cls.id} name={dialog.cls.name} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
