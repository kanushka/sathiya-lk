// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { hasName, nameTaken, pickName, setupUses, subjectClasses, usageCount, type Lang, type Subject } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSchool, useYear } from '../../app/SchoolProvider';
import { matchesQuery } from '../../lib/search';
import { useReadOnly } from '../../ui/AdminLayout';
import { ActionMenu } from '../../ui/ActionMenu';
import { Badge } from '../../ui/Badge';
import { Button, focusRingClass } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { inputClass } from '../../ui/Field';
import { ListRow, ListSection, ListTile } from '../../ui/GroupedList';
import { LoadingState } from '../../ui/LoadingState';
import { PageHeader } from '../../ui/PageHeader';
import { cx } from '../../ui/cx';
import { PHONE_QUERY, useMediaQuery } from '../../ui/PhoneNotice';
import { Table, TBody, Td, Th, THead, Tr } from '../../ui/Table';
import { useToast } from '../../ui/Toast';
import { ImportModal } from '../import/ImportModal';
import { DeleteSetupModal } from '../teachers/DeleteSetupModal';
import * as api from './api';
import { InlineInput } from './InlineInput';
import { SHORT_MAX } from './palette';
import { missingDefaults } from './standard';
import { SubjectClassesModal } from './SubjectClassesModal';
import { SubjectModal } from './SubjectModal';

type Dialog = { kind: 'add' } | { kind: 'edit'; subject: Subject } | { kind: 'import' } | { kind: 'delete'; subject: Subject } | { kind: 'classes'; subject: Subject } | null;

const CHIPS = 5;

export function SubjectsPage() {
  const { t, i18n } = useTranslation('subjects');
  const lang = i18n.language as Lang;
  const school = useSchool();
  const { entries } = useYear();
  const readOnly = useReadOnly();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const subjects = [...school.subjects].sort((a, b) => pickName(a, lang).localeCompare(pickName(b, lang)));
  const rows = search.trim() ? subjects.filter((s) => matchesQuery([s.nameEn, s.nameSi ?? '', s.short], search)) : subjects;

  async function loadStandard() {
    setLoading(true);
    try {
      const toAdd = missingDefaults(school.subjects, await api.fetchDefaultSubjects());
      if (toAdd.length > 0) await api.addSubjects(school.school.id, toAdd);
      toast.show(t('page.loaded', { count: toAdd.length }), toAdd.length > 0 ? 'success' : 'info');
    } catch {
      toast.show(t('page.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }

  async function edit(s: Subject, patch: Partial<Omit<Subject, 'id'>>) {
    const others = school.subjects.filter((x) => x.id !== s.id);
    const otherNames = others.flatMap((x) => [x.nameEn, x.nameSi]);
    const clash = [
      patch.nameEn !== undefined && nameTaken(patch.nameEn, otherNames) ? patch.nameEn : null,
      patch.nameSi !== undefined && nameTaken(patch.nameSi, otherNames) ? patch.nameSi : null,
    ].find((n) => n !== null);
    if (!hasName({ ...s, ...patch })) {
      toast.show(t('common:names.missing'), 'error');
      return;
    }
    if (clash) {
      toast.show(t('modal.errors.nameTaken', { name: clash }), 'error');
      return;
    }
    try {
      const { id: _id, ...current } = s;
      await api.updateSubject(school.school.id, s.id, { ...current, ...patch });
    } catch {
      toast.show(t('page.saveFailed'), 'error');
    }
  }

  const hasSubjects = school.loading || subjects.length > 0;
  const add = (
    <Button variant="primary" onClick={() => setDialog({ kind: 'add' })}>
      {t('page.add')}
    </Button>
  );

  const other: Lang = lang === 'si' ? 'en' : 'si';
  const usage = new Map(subjects.map((s) => [s.id, usageCount('subject', s.id, school, entries)]));
  const links = new Map(subjects.map((s) => [s.id, subjectClasses(s.id, school, entries)]));
  const activities = (id: string) => setupUses('subject', id, school, entries).activities ?? 0;
  const linkMeta = (s: Subject) => {
    const n = links.get(s.id)?.length ?? 0;
    const slots = usage.get(s.id) ?? 0;
    if (n > 0) return t('classes.meta', { classes: t('classes.classCount', { count: n }), slots: slots > 0 ? t('page.slots', { count: slots }) : t('classes.notPlaced') });
    const other = activities(s.id);
    return other > 0 ? t('classes.otherOnly', { count: other }) : t('classes.none');
  };
  const phoneRow = (s: Subject) => {
    const name = pickName(s, lang);
    const missing = !(other === 'si' ? s.nameSi : s.nameEn)?.trim();
    const used = usage.get(s.id) ?? 0;
    return (
      <ListRow
        key={s.id}
        lead={<ListTile label={s.short} color={s.color} />}
        title={name}
        detail={
          missing ? (
            <Badge tone="warning">{t('page.showsOther', { name })}</Badge>
          ) : (
            pickName(s, other)
          )
        }
        onOpen={readOnly ? undefined : () => setDialog({ kind: 'edit', subject: s })}
        openLabel={t('phone.editFor', { name })}
        meta={linkMeta(s)}
        action={
          !readOnly && used === 0
            ? { label: t('page.delete'), ariaLabel: t('phone.deleteFor', { name }), tone: 'danger', onClick: () => setDialog({ kind: 'delete', subject: s }) }
            : undefined
        }
      />
    );
  };
  const unused = rows.filter((s) => usage.get(s.id) === 0);
  const inUse = rows.filter((s) => (usage.get(s.id) ?? 0) > 0);

  const searchBox = (
    <input
      type="search"
      aria-label={t('page.search')}
      placeholder={t('page.search')}
      className={inputClass}
      value={search}
      onChange={(e) => setSearch(e.target.value)}
    />
  );

  return (
    <div>
      <PageHeader
        title={t('page.title')}
        subtitle={t('page.intro')}
        phoneActions={readOnly || !hasSubjects ? null : add}
        actions={
          <>
            {subjects.length > 0 && <div className="w-[220px]">{searchBox}</div>}
            {!readOnly && (
              <>
                {hasSubjects && (
                  <Button onClick={() => void loadStandard()} loading={loading}>
                    {t('page.loadStandard')}
                  </Button>
                )}
                <Button onClick={() => setDialog({ kind: 'import' })}>{t('import:open')}</Button>
                {hasSubjects && add}
              </>
            )}
          </>
        }
      />

      {isPhone && !readOnly && (
        <div className={cx('mb-4 grid gap-2.5', hasSubjects ? 'grid-cols-2' : 'grid-cols-1')}>
          {hasSubjects && (
            <Button size="lg" className="h-auto min-h-11 py-1.5 leading-tight" onClick={() => void loadStandard()} loading={loading}>
              {t('page.loadStandard')}
            </Button>
          )}
          <Button size="lg" onClick={() => setDialog({ kind: 'import' })}>
            {t('import:open')}
          </Button>
        </div>
      )}

      {isPhone && subjects.length > 0 && <div className="mb-4 [&_input]:h-11">{searchBox}</div>}

      {school.loading ? (
        <LoadingState />
      ) : subjects.length === 0 ? (
        <EmptyState
          icon="subjects"
          title={t('page.empty')}
          body={t('page.emptyBody')}
          action={
            readOnly ? undefined : (
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button variant="primary" onClick={() => void loadStandard()} loading={loading}>
                  {t('page.loadStandard')}
                </Button>
                <Button onClick={() => setDialog({ kind: 'add' })}>{t('page.add')}</Button>
              </div>
            )
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState icon="search" title={t('page.noMatch')} />
      ) : isPhone ? (
        <>
          {unused.length > 0 && (
            <ListSection title={t('phone.unused')} count={unused.length} tone="warning">
              {unused.map(phoneRow)}
            </ListSection>
          )}
          {inUse.length > 0 && (
            <ListSection title={t('phone.used')} count={inUse.length}>
              {inUse.map(phoneRow)}
            </ListSection>
          )}
        </>
      ) : (
        <Table className="md:min-w-[720px]">
          <THead>
            <tr>
              <Th className="w-16">{t('page.cols.colour')}</Th>
              <Th>{t('page.cols.english')}</Th>
              <Th>{t('page.cols.sinhala')}</Th>
              <Th className="w-32">{t('page.cols.short')}</Th>
              <Th>{t('page.cols.classes')}</Th>
              {!readOnly && <Th className="w-24">{t('page.cols.actions')}</Th>}
            </tr>
          </THead>
          <TBody>
            {rows.map((s) => (
              <Tr key={s.id}>
                <Td>
                  <span
                    className="block h-[22px] w-[22px] rounded-md border border-black/10"
                    style={{ background: s.color }}
                    role="img"
                    aria-label={`${pickName(s, lang)} ${s.color}`}
                  />
                </Td>
                <Td>
                  <InlineInput
                    label={t('page.fields.english', { name: pickName(s, lang) })}
                    value={s.nameEn}
                    placeholder={s.nameEn.trim() ? undefined : t('page.showsOther', { name: pickName(s, 'si') })}
                    readOnly={readOnly}
                    className="font-semibold"
                    onCommit={(v) => void edit(s, { nameEn: v })}
                  />
                </Td>
                <Td>
                  <InlineInput
                    label={t('page.fields.sinhala', { name: pickName(s, lang) })}
                    value={s.nameSi ?? ''}
                    placeholder={s.nameSi?.trim() ? undefined : t('page.showsOther', { name: pickName(s, 'en') })}
                    readOnly={readOnly}
                    onCommit={(v) => void edit(s, { nameSi: v })}
                  />
                </Td>
                <Td>
                  <InlineInput
                    label={t('page.fields.short', { name: pickName(s, lang) })}
                    value={s.short}
                    required
                    maxLength={SHORT_MAX}
                    readOnly={readOnly}
                    onCommit={(v) => void edit(s, { short: v })}
                  />
                </Td>
                <Td>
                  {(links.get(s.id)?.length ?? 0) > 0 || activities(s.id) > 0 ? (
                    <button
                      type="button"
                      aria-label={t('classes.open', { name: pickName(s, lang) })}
                      onClick={() => setDialog({ kind: 'classes', subject: s })}
                      className={cx(
                        '-mx-2 -my-1.5 flex min-h-11 w-full flex-col items-start gap-1.5 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-line-strong hover:bg-white',
                        focusRingClass,
                      )}
                    >
                      {(links.get(s.id)?.length ?? 0) > 0 && (
                        <span className="flex flex-wrap gap-1">
                          {links.get(s.id)!.slice(0, CHIPS).map((u) => (
                            <Chip key={u.classId} color={s.color}>
                              {u.className}
                            </Chip>
                          ))}
                          {links.get(s.id)!.length > CHIPS && (
                            <span className="inline-flex h-[26px] items-center px-1 text-[13px] font-semibold text-ink-soft">
                              {t('classes.more', { count: links.get(s.id)!.length - CHIPS })}
                            </span>
                          )}
                        </span>
                      )}
                      <span className="text-xs text-ink-muted">{linkMeta(s)}</span>
                    </button>
                  ) : (
                    <span className="text-[13px] text-ink-muted">{linkMeta(s)}</span>
                  )}
                </Td>
                {!readOnly && (
                  <Td>
                    <ActionMenu
                      variant="ghost"
                      label={t('page.moreFor', { name: pickName(s, lang) })}
                      items={[
                        { key: 'edit', label: t('page.edit'), icon: 'edit', onSelect: () => setDialog({ kind: 'edit', subject: s }) },
                        { key: 'delete', label: t('page.delete'), icon: 'trash', tone: 'danger', onSelect: () => setDialog({ kind: 'delete', subject: s }) },
                      ]}
                    />
                  </Td>
                )}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {hasSubjects && <p className="mt-3 text-[13px] text-ink-soft">{t('page.footnote')}</p>}

      {dialog?.kind === 'add' && <SubjectModal onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && <SubjectModal subject={dialog.subject} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'import' && <ImportModal onClose={() => setDialog(null)} />}
      {dialog?.kind === 'classes' && (
        <SubjectClassesModal
          name={pickName(dialog.subject, lang)}
          uses={links.get(dialog.subject.id) ?? []}
          activities={activities(dialog.subject.id)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteSetupModal
          schoolId={school.school.id}
          kind="subject"
          id={dialog.subject.id}
          name={pickName(dialog.subject, lang)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
