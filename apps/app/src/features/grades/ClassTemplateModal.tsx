// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import {
  classTemplateChangeIsBlocked,
  effectivePlan,
  formatAmount,
  pickName,
  planKey,
  teacherDisplayName,
  type ClassTemplateClash,
  type ClassTemplateLesson,
  type ClassTemplateSummary,
  type Lang,
  type SchoolClass,
  type SchoolContext,
} from '@sathiya/core';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { RadioGroup } from '../../ui/RadioGroup';
import { Table, TBody, Td, Th, THead, Tr } from '../../ui/Table';
import { classNames, planItemName } from '../timetable/labels';
import { leavesTarget, periodTimeChanges, totalGroups } from './templateChange';

const MAX_LISTED = 10;

type Scope = 'class' | 'grade';

export interface ClassTemplateModalProps {
  ctx: SchoolContext;
  cls: SchoolClass;
  templateId: string;
  summary: ClassTemplateSummary;
  /** Resolves to null when the check failed and the error was shown. */
  onCheck: (classIds: string[]) => Promise<ClassTemplateSummary | null>;
  onConfirm: (classIds: string[]) => Promise<boolean>;
  onClose: () => void;
}

export function ClassTemplateModal({ ctx, cls, templateId, summary: first, onCheck, onConfirm, onClose }: ClassTemplateModalProps) {
  const { t, i18n } = useTranslation('grades');
  const lang = i18n.language as Lang;
  const [scope, setScope] = useState<Scope>('class');
  const [summaries, setSummaries] = useState<Partial<Record<Scope, ClassTemplateSummary>>>({ class: first });
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);

  const gradeOf = (c: SchoolClass) => ctx.grades.find((g) => g.id === c.gradeId);
  const summary = summaries[scope] ?? first;
  const blocked = classTemplateChangeIsBlocked(summary);
  const listOf = (ids: string[]) => ids.map((id) => classNames(ctx, [id])).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ');
  const names = listOf(summary.classIds);
  const target = ctx.templates.find((x) => x.id === templateId);
  const gradeIds = ctx.classes.filter((c) => c.gradeId === cls.gradeId && c.templateId !== templateId).sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.id);
  const canWiden = gradeIds.some((id) => !first.classIds.includes(id));

  const fromIds = [...new Set(ctx.classes.filter((c) => summary.classIds.includes(c.id)).map((c) => c.templateId))];
  const from = fromIds.flatMap((id) => ctx.templates.filter((x) => x.id === id));
  const times = target ? from.flatMap((x) => periodTimeChanges(x, target).map((g) => ({ ...g, template: x }))) : [];
  const totals = totalGroups(summary);
  const offTarget = new Set(summary.totals.filter(leavesTarget).map((r) => r.key)).size;

  const day = (d: number) => t(`days.long.${d}`, { ns: 'common' });
  const period = (n: number) => t('periods.periodN', { ns: 'common', n });
  const range = (x: { start: string; end: string } | null) => (x ? `${x.start}–${x.end}` : '–');
  const itemName = (classId: string, key: string) => {
    const c = ctx.classes.find((x) => x.id === classId);
    const grade = c && gradeOf(c);
    const item = c && grade && effectivePlan(c, grade).find((p) => planKey(p) === key);
    return item ? planItemName(item, ctx, lang) : key;
  };
  const lessonName = (l: ClassTemplateLesson) => {
    if (l.groupKey !== undefined) return itemName(l.classIds[0]!, `group:${l.groupKey}`);
    const s = ctx.subjects.find((x) => x.id === l.subjectId);
    return s ? pickName(s, lang) : l.subjectId;
  };
  const clashName = (c: ClassTemplateClash) => {
    if (c.kind === 'class') return classNames(ctx, [c.id]);
    const x = ctx.teachers.find((tt) => tt.id === c.id);
    return x ? teacherDisplayName(x, lang) : c.id;
  };

  async function choose(next: Scope) {
    if (checking || saving || next === scope) return;
    if (!summaries[next]) {
      setChecking(true);
      const res = await onCheck(gradeIds);
      setChecking(false);
      if (!res) return;
      setSummaries((s) => ({ ...s, [next]: res }));
    }
    setScope(next);
  }

  async function confirm() {
    if (saving || checking) return;
    setSaving(true);
    if (await onConfirm(summary.classIds)) onClose();
    else setSaving(false);
  }

  const heading = (text: string) => <h3 className="m-0 mb-1.5 mt-4 text-[13px] font-semibold text-ink-soft">{text}</h3>;

  return (
    <Modal
      open
      width={600}
      title={t(blocked ? 'classTemplate.blockedTitle' : 'classTemplate.title', { classes: names })}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t(blocked ? 'classTemplate.close' : 'classTemplate.cancel')}
          </Button>
          {!blocked && (
            <Button variant="primary" onClick={() => void confirm()} disabled={checking} loading={saving} loadingLabel={t('busy.saving', { ns: 'common' })}>
              {t('classTemplate.confirm')}
            </Button>
          )}
        </>
      }
    >
      <p className="m-0 text-sm font-semibold text-ink">{t('classTemplate.fromTo', { from: from.map((x) => x.name).join(', '), to: target?.name ?? '' })}</p>
      {!blocked && summary.lessons > 0 && <p className="m-0 mt-1 text-sm text-ink-soft">{t('classTemplate.lessons', { count: summary.lessons })}</p>}

      {canWiden && (
        <RadioGroup<Scope>
          name="template-scope"
          className="mt-4"
          label={t('classTemplate.scope')}
          value={scope}
          onChange={(v) => void choose(v)}
          options={[
            { value: 'class', label: t('classTemplate.only', { classes: listOf(first.classIds) }), disabled: checking || saving },
            { value: 'grade', label: t('classTemplate.grade', { n: gradeOf(cls)?.number ?? '', classes: listOf(gradeIds) }), disabled: checking || saving },
          ]}
        />
      )}
      {checking && (
        <p role="status" className="m-0 mt-2 text-[13px] text-ink-soft">
          {t('busy.working', { ns: 'common' })}
        </p>
      )}
      {first.classIds.length > 1 && <p className="m-0 mt-2 text-[13px] text-ink-soft">{t('classTemplate.shared', { classes: listOf(first.classIds) })}</p>}

      {blocked ? (
        <>
          {summary.outside.length > 0 && (
            <Problems title={t('classTemplate.outside', { count: summary.outside.length })} more={(n) => t('classTemplate.more', { count: n })}>
              {summary.outside.map((l) => (
                <li key={l.entryId}>{t('classTemplate.lesson', { classes: classNames(ctx, l.classIds), day: day(l.day), period: period(l.period), subject: lessonName(l) })}</li>
              ))}
            </Problems>
          )}
          {summary.clashes.length > 0 && (
            <Problems title={t('classTemplate.clashes', { count: summary.clashes.length })} more={(n) => t('classTemplate.more', { count: n })}>
              {summary.clashes.map((c) => (
                <li key={`${c.id}-${c.sides[0].entryId}-${c.sides[1].entryId}`}>
                  {`${clashName(c)} · ${day(c.day)} · ${c.sides.map((s) => `${classNames(ctx, s.classIds)} ${period(s.period)} (${range(s)})`).join(' · ')}`}
                </li>
              ))}
            </Problems>
          )}
          <p className="m-0 mt-3 text-[13px] text-ink-soft">{t('classTemplate.blockedHelp')}</p>
        </>
      ) : (
        <>
          {totals.map((g) => (
            <div key={g.classIds.join()}>
              {heading(totals.length > 1 ? `${t('classTemplate.totals')} · ${listOf(g.classIds)}` : t('classTemplate.totals'))}
              <Table>
                <THead>
                  <tr>
                    <Th>{t('classTemplate.subject')}</Th>
                    <Th>{t('classTemplate.now')}</Th>
                    <Th>{t('classTemplate.new')}</Th>
                    <Th>{t('classTemplate.target')}</Th>
                  </tr>
                </THead>
                <TBody>
                  {g.rows.map((r) => (
                    <Tr key={r.key}>
                      <Td>{itemName(r.classId, r.key)}</Td>
                      <Td>{formatAmount(r.before, r.unit, lang)}</Td>
                      <Td className={r.after === r.needed ? undefined : 'font-semibold text-warning'}>{formatAmount(r.after, r.unit, lang)}</Td>
                      <Td>{formatAmount(r.needed, r.unit, lang)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          ))}
          {summary.lessons > 0 && totals.length === 0 && <p className="m-0 mt-4 text-sm text-ink-soft">{t('classTemplate.totalsSame')}</p>}
          {(offTarget > 0 || summary.olderPublished !== undefined) && (
            <Alert tone="warning" className="mt-3">
              {offTarget > 0 && <p className="m-0">{t('classTemplate.offTarget', { count: offTarget })}</p>}
              {summary.olderPublished !== undefined && <p className="m-0">{t('classTemplate.older', { year: summary.olderPublished })}</p>}
            </Alert>
          )}
          {times.map((g) => (
            <div key={`${g.template.id}-${g.days.join()}`}>
              {heading([t('classTemplate.times'), ...(from.length > 1 ? [g.template.name] : []), ...(g.days.length < 5 ? [g.days.map(day).join(', ')] : [])].join(' · '))}
              <Table>
                <THead>
                  <tr>
                    <Th>{t('periods.period', { ns: 'common' })}</Th>
                    <Th>{t('classTemplate.now')}</Th>
                    <Th>{t('classTemplate.new')}</Th>
                  </tr>
                </THead>
                <TBody>
                  {g.rows.map((r) => (
                    <Tr key={r.period}>
                      <Td>{period(r.period)}</Td>
                      <Td>{range(r.before)}</Td>
                      <Td>{range(r.after)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          ))}
          <p className="m-0 mt-3 text-[13px] text-ink-soft">{t('classTemplate.note')}</p>
        </>
      )}
    </Modal>
  );
}

function Problems({ title, more, children }: { title: string; more: (n: number) => string; children: ReactNode[] }) {
  const rest = children.length - MAX_LISTED;
  return (
    <Alert tone="danger" className="mt-4">
      <p className="m-0">{title}</p>
      <ul className="m-0 mt-1 list-disc pl-5 font-normal">
        {children.slice(0, MAX_LISTED)}
        {rest > 0 && <li>{more(rest)}</li>}
      </ul>
    </Alert>
  );
}
