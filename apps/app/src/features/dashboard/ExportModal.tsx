// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { buildSnapshots, chooseSnapshots, codeClashes, teacherCode, teacherDisplayName, timetableSheets, zonalSheets, type Entry, type ExportChoice, type Lang, type SchoolContext, type Year } from '@sathiya/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { LinkButton } from '../../ui/LinkButton';
import { Modal } from '../../ui/Modal';
import { MultiSelect } from '../../ui/MultiSelect';
import { RadioGroup } from '../../ui/RadioGroup';
import { useToast } from '../../ui/Toast';
import { downloadBlob } from '../import/template';
import { useAdminBase } from '../timetable/paths';
import { exportFileName, sheetText, timetableXlsx, zonalText } from './exportXlsx';

type Kind = ExportChoice['kind'];

export interface ExportModalProps {
  ctx: SchoolContext;
  entries: Entry[];
  year: Year;
  onClose: () => void;
}

export function ExportModal({ ctx, entries, year, onClose }: ExportModalProps) {
  const { t, i18n } = useTranslation('dashboard');
  const lang: Lang = i18n.language === 'si' ? 'si' : 'en';
  const toast = useToast();
  const base = useAdminBase();
  const [kind, setKind] = useState<Kind>('classes');
  const [grades, setGrades] = useState<string[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const snaps = useMemo(() => buildSnapshots(ctx, entries, year), [ctx, entries, year]);
  const choice: ExportChoice =
    kind === 'grades' ? { kind, grades: grades.map(Number) } : kind === 'someTeachers' ? { kind, teacherIds } : { kind };
  const chosen = chooseSnapshots(snaps, choice);
  const zonal = useMemo(
    () => (kind === 'zonal' ? zonalSheets({ ctx, entries, snaps }, { lang, text: zonalText(i18n, lang) }) : []),
    [kind, ctx, entries, snaps, lang, i18n],
  );
  const count = kind === 'zonal' ? zonal.length : chosen.classes.length + chosen.teachers.length;
  const teacherName = (id: string) => {
    const teacher = ctx.teachers.find((x) => x.id === id);
    return teacher ? teacherDisplayName(teacher, lang) : id;
  };
  const clashes = kind === 'zonal' ? codeClashes(ctx.teachers) : [];
  const missing = kind === 'zonal' ? ctx.teachers.filter((x) => !teacherCode(x)).map((x) => teacherName(x.id)) : [];

  const gradeOptions = [...new Set(snaps.classes.map((c) => c.gradeNumber))]
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: t('classes.grade', { n }) }));
  const teacherOptions = chooseSnapshots(snaps, { kind: 'teachers' }).teachers.map((s) => ({
    value: s.teacherId,
    label: `${(lang === 'si' && s.nameSi) || s.name} · ${s.staffId}`,
  }));

  async function download() {
    if (saving || count === 0) return;
    setSaving(true);
    try {
      const sheets = kind === 'zonal' ? zonal : timetableSheets(chosen, { lang, text: sheetText(i18n, lang), subjects: ctx.subjects, teachers: ctx.teachers, entries });
      const blob = await timetableXlsx(sheets);
      // The dashboard unmounts this dialog when the school stops being active, so a late file is dropped.
      if (!open.current) return;
      downloadBlob(blob, exportFileName(year.label, kind === 'zonal' ? 'zonal' : chosen.classes.length ? 'classes' : 'teachers'));
      onClose();
    } catch {
      toast.show(t('export.failed'), 'error');
      setSaving(false);
    }
  }

  const sub = (children: ReactNode) => <div className="ml-7 mt-2.5">{children}</div>;

  return (
    <Modal
      open
      width={520}
      title={t('export.title')}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <span className="mr-auto text-[13px] text-ink-soft">{t('export.sheets', { count })}</span>
          <Button onClick={onClose} disabled={saving}>
            {t('export.cancel')}
          </Button>
          <Button variant="primary" onClick={() => void download()} disabled={count === 0} loading={saving} loadingLabel={t('busy.working', { ns: 'common' })}>
            <Icon name="download" size={16} />
            {t('export.download')}
          </Button>
        </>
      }
    >
      <p className="m-0 mb-[18px] text-sm text-ink-soft">{t('export.body', { year: year.label })}</p>
      <RadioGroup<Kind>
        name="export-kind"
        label={t('export.what')}
        value={kind}
        onChange={setKind}
        options={[
          { value: 'classes', label: <Choice label={t('export.classes')} hint={t('export.classesHint', { count: snaps.classes.length })} /> },
          { value: 'teachers', label: <Choice label={t('export.teachers')} hint={t('export.teachersHint', { count: snaps.teachers.length })} /> },
          { value: 'grades', label: <Choice label={t('export.grades')} hint={t('export.gradesHint')} /> },
          { value: 'someTeachers', label: <Choice label={t('export.someTeachers')} hint={t('export.someTeachersHint')} /> },
          { value: 'zonal', label: <Choice label={t('export.zonal')} hint={t('export.zonalHint')} /> },
        ]}
      />
      {(clashes.length > 0 || missing.length > 0) && (
        <Alert tone="warning" className="mt-4">
          {clashes.map((c) => (
            <p key={c.code} className="m-0">
              {t('export.codeClash', { code: c.code, names: c.teacherIds.map(teacherName).join(', ') })}
            </p>
          ))}
          {missing.length > 0 && <p className="m-0">{t('export.codeMissing', { count: missing.length, names: missing.join(', ') })}</p>}
          <LinkButton to={`${base}/teachers`} size="sm" className="mt-2">
            {t('export.fixCodes')}
          </LinkButton>
        </Alert>
      )}
      {kind === 'grades' &&
        sub(
          <MultiSelect
            aria-label={t('export.gradesLabel')}
            value={grades}
            onChange={setGrades}
            options={gradeOptions}
            placeholder={t('export.gradesPlaceholder')}
            maxChips={Infinity}
            wrap
            selectAll
            getRemoveLabel={(o) => t('export.remove', { name: o.label })}
          />,
        )}
      {kind === 'someTeachers' &&
        sub(
          <MultiSelect
            aria-label={t('export.teachersLabel')}
            value={teacherIds}
            onChange={setTeacherIds}
            options={teacherOptions}
            placeholder={t('export.teachersPlaceholder')}
            searchable
            searchPlaceholder={t('export.teachersSearch')}
            wrap
            getRemoveLabel={(o) => t('export.remove', { name: o.label })}
          />,
        )}
    </Modal>
  );
}

function Choice({ label, hint }: { label: string; hint: string }) {
  return (
    <span>
      {label}
      <span className="mt-0.5 block text-xs text-ink-muted">{hint}</span>
    </span>
  );
}
