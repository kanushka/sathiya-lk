// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { pickName, type Grade, type Lang, type Subject } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';

export interface CopyPlanModalProps {
  target: Grade;
  grades: Grade[];
  subjects: Subject[];
  onCopy: (source: Grade, targets: Grade[]) => Promise<boolean>;
  onClose: () => void;
}

export function CopyPlanModal({ target, grades, subjects, onCopy, onClose }: CopyPlanModalProps) {
  const { t, i18n } = useTranslation('grades');
  const lang = i18n.language as Lang;
  const sources = grades.filter((g) => g.id !== target.id && g.plan.length > 0);
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  const [also, setAlso] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const source = sources.find((g) => g.id === sourceId);
  const others = grades.filter((g) => g.id !== target.id && g.id !== sourceId);
  const targets = [target, ...others.filter((g) => also.has(g.id))];
  const gradeList = targets.map((g) => t('rail.grade', { n: g.number })).join(', ');
  const byId = new Map(subjects.map((s) => [s.id, s]));

  const toggle = (id: string) =>
    setAlso((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function copy() {
    if (!source || saving) return;
    setSaving(true);
    if (await onCopy(source, targets)) onClose();
    else setSaving(false);
  }

  return (
    <Modal
      open
      width={560}
      title={t('copyPlan.title', { n: target.number })}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t('copyPlan.cancel')}
          </Button>
          <Button variant="primary" onClick={() => void copy()} loading={saving} disabled={!source}>
            <Icon name="copy" size={16} />
            {t('copyPlan.copy')}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-ink-soft">{t('copyPlan.intro')}</p>
      <Field label={t('copyPlan.from')}>
        <Select
          value={sourceId}
          onChange={(v) => {
            setSourceId(v);
            setAlso((prev) => new Set([...prev].filter((id) => id !== v)));
          }}
          options={sources.map((g) => ({ value: g.id, label: t('copyPlan.source', { n: g.number, count: g.plan.length }) }))}
        />
      </Field>
      {source && (
        <ul aria-label={t('copyPlan.from')} className="m-0 mt-3 mb-4 flex list-none flex-wrap gap-1.5 rounded-[10px] border border-line-soft p-2.5">
          {source.plan.map((p) => (
            <li key={p.kind === 'group' ? `g:${p.key}` : `s:${p.subjectId}`}>
              <Chip>
                {p.kind === 'subject'
                  ? (byId.get(p.subjectId) ? pickName(byId.get(p.subjectId)!, lang) : p.subjectId)
                  : `${pickName(p, lang)} (${t('copyPlan.options', { count: p.optionSubjectIds.length })})`}
              </Chip>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <fieldset className="mb-3 border-0 p-0">
          <legend className="mb-1.5 text-[13px] font-semibold text-ink-soft">{t('copyPlan.also')}</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {others.map((g) => (
              <Checkbox key={g.id} checked={also.has(g.id)} onChange={() => toggle(g.id)} label={t('rail.grade', { n: g.number })} />
            ))}
          </div>
        </fieldset>
      )}
      <Alert tone="warning">{t('copyPlan.replace', { grades: gradeList })}</Alert>
      <p className="mt-2 mb-0 text-[13px] text-ink-soft">{t('copyPlan.placed')}</p>
    </Modal>
  );
}
