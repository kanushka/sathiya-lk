// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import {
  asksLanguage,
  formatAmount,
  matchSuggestion,
  pickName,
  STANDARD_SUBJECTS,
  SUGGEST_RELIGIONS,
  suggestDefaults,
  suggestedFree,
  suggestedPlan,
  type Grade,
  type Lang,
  type MainLanguage,
  type PlanItem,
  type School,
  type Subject,
} from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { fitColor, planFit, planMinutes, planTotal, type PlanCapacity } from './planModel';

const LANGUAGES: readonly MainLanguage[] = ['Sinhala', 'Tamil'];
const defaultsFor = (language: MainLanguage) => suggestDefaults([language === 'Tamil' ? 'ta' : 'si']);

export interface SuggestPlanModalProps {
  grade: Grade;
  yearLabel: string;
  medium?: School['medium'];
  subjects: Subject[];
  capacity: PlanCapacity;
  onUse: (plan: PlanItem[]) => Promise<boolean>;
  onClose: () => void;
}

export function SuggestPlanModal({ grade, yearLabel, medium, subjects, capacity, onUse, onClose }: SuggestPlanModalProps) {
  const { t, i18n } = useTranslation('grades');
  const lang = i18n.language as Lang;
  const [choice, setChoice] = useState(() => suggestDefaults(medium));
  const [saving, setSaving] = useState(false);
  const n = grade.number;
  const { plan, missing } = matchSuggestion(suggestedPlan({ grade: n, yearLabel, ...choice }) ?? [], subjects);
  const singles = plan.filter((p) => p.kind === 'subject');
  const groups = plan.filter((p) => p.kind === 'group');
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const subjectName = (id: string) => pickName(byId.get(id)!, lang);
  const amount = (p: PlanItem) => formatAmount(p.perWeek, p.unit ?? 'periods', lang);
  const total = planTotal(plan);
  const timed = planMinutes(plan);
  const [beforeTimed, afterTimed] = t('plan.timedOnly', { amount: '|' }).split('|');
  const free = suggestedFree(n);
  const note = [n >= 12 && t('suggest.streams'), free > 0 && t('suggest.free', { count: free })].filter(Boolean).join(' ');
  const options = <V extends string>(names: readonly V[]) =>
    names.map((value) => ({ value, label: pickName(STANDARD_SUBJECTS.find((s) => s.nameEn === value)!, lang) }));

  const changeLanguage = (language: MainLanguage) =>
    setChoice((c) => {
      const next = defaultsFor(language);
      return c.religion === defaultsFor(c.language).religion ? next : { ...next, religion: c.religion };
    });

  async function use() {
    if (saving) return;
    setSaving(true);
    if (await onUse(plan)) onClose();
    else setSaving(false);
  }

  return (
    <Modal
      open
      width={560}
      title={t('suggest.title', { n })}
      subtitle={t('suggest.subtitle', { year: yearLabel })}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button className="max-md:h-11" onClick={onClose} disabled={saving}>
            {t('suggest.skip')}
          </Button>
          <Button variant="primary" className="max-md:h-11 max-md:flex-1" onClick={() => void use()} loading={saving} disabled={plan.length === 0}>
            {t('suggest.use')}
          </Button>
        </>
      }
    >
      {asksLanguage(n) && (
        <div className="mb-5 grid grid-cols-2 gap-4">
          <Field label={t('suggest.language')} className="min-w-0">
            <Select className="max-md:[&>button]:h-11" value={choice.language} disabled={saving} onChange={changeLanguage} options={options(LANGUAGES)} />
          </Field>
          <Field label={t('suggest.religion')} className="min-w-0">
            <Select className="max-md:[&>button]:h-11" value={choice.religion} disabled={saving} onChange={(religion) => setChoice((c) => ({ ...c, religion }))} options={options(SUGGEST_RELIGIONS)} />
          </Field>
        </div>
      )}
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 text-[13px] font-semibold text-ink-soft">{t('suggest.heading')}</h3>
        <p className="m-0 text-sm">
          {timed > 0 ? (
            <>
              {beforeTimed}
              <b className="whitespace-nowrap text-lg">{formatAmount(timed, 'minutes', lang)}</b>
              {afterTimed}
            </>
          ) : (
            <>
              <b className={`text-lg ${fitColor[planFit(total, capacity)]}`}>
                {total} / {capacity.max}
              </b>{' '}
              {t('plan.periodsInWeek')}
            </>
          )}
        </p>
      </div>
      {singles.length > 0 && (
        <ul aria-label={t('suggest.heading')} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {singles.map((p) => (
            <li key={p.subjectId} className="max-w-full">
              <Chip className="h-7! max-w-full bg-surface-3! px-2.5!">
                {subjectName(p.subjectId)} <b className="ml-1 text-ink-muted">{amount(p)}</b>
              </Chip>
            </li>
          ))}
        </ul>
      )}
      {groups.length > 0 && (
        <ul aria-label={t('suggest.groups')} className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {groups.map((g) => (
            <li key={g.key} className="rounded-lg bg-warning-soft/40 px-3 py-2.5 text-[13px] leading-normal text-ink-soft">
              <strong className="text-sm text-ink">{pickName(g, lang)}</strong>{' '}
              <Badge tone="warning" className="mx-1 align-middle uppercase tracking-wide">
                {t('plan.group')}
              </Badge>{' '}
              <b>{amount(g)}</b>
              <br />
              {g.optionSubjectIds.map(subjectName).join(', ')}
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && <p className="m-0 mt-3 text-[13px] text-ink-soft">{t('suggest.missing', { list: missing.map((m) => pickName(m, lang)).join(', ') })}</p>}
      {note && <p className="m-0 mt-3 text-[13px] text-ink-soft">{note}</p>}
    </Modal>
  );
}
