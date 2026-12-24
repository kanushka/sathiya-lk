// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan

import type { Entry, EntryDraft, SchoolClass } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';

const AT_ONCE = 5;

export interface ClearClassModalProps {
  cls: SchoolClass;
  entries: Entry[];
  onClose(): void;
  onSave(d: EntryDraft): Promise<boolean>;
  onRemove(id: string): Promise<boolean>;
}

export function ClearClassModal({ cls, entries, onClose, onSave, onRemove }: ClearClassModalProps) {
  const { t } = useTranslation('timetable');
  const { t: tc } = useTranslation('common');
  const [list] = useState(entries);
  const [done, setDone] = useState<number | null>(null);
  const shared = list.filter((e) => e.classIds.length > 1).length;
  const running = done !== null;

  function clearOne(e: Entry): Promise<boolean> {
    if (e.classIds.length === 1) return onRemove(e.id);
    const { teacherIds: _teacherIds, ...rest } = e;
    return onSave({ ...rest, classIds: e.classIds.filter((id) => id !== cls.id) });
  }

  async function run() {
    setDone(0);
    for (let i = 0; i < list.length; i += AT_ONCE) {
      const results = await Promise.all(list.slice(i, i + AT_ONCE).map(clearOne));
      if (results.includes(false)) break;
      setDone(i + results.length);
    }
    onClose();
  }

  return (
    <Modal
      open
      width={460}
      title={t('clearClass.title', { class: cls.name })}
      onClose={onClose}
      busy={running}
      footer={
        <>
          <Button onClick={onClose} disabled={running}>
            {tc('buttons.cancel')}
          </Button>
          <Button variant="dangerSolid" loading={running} loadingLabel={t('clearClass.running', { done: done ?? 0, count: list.length })} onClick={() => void run()}>
            {t('clearClass.confirm', { count: list.length })}
          </Button>
        </>
      }
    >
      <p className="m-0 text-sm text-ink-soft">{t('clearClass.body', { count: list.length, class: cls.name })}</p>
      {shared > 0 && <p className="mb-0 mt-2 text-sm text-ink-soft">{t('clearClass.shared', { count: shared, class: cls.name })}</p>}
    </Modal>
  );
}
