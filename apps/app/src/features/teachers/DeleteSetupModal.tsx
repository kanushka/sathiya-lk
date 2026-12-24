// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import type { ReactNode } from 'react';
import { totalUses, type SetupUse, type SetupUses } from '@sathiya/core';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { FormError } from '../../ui/FormError';
import { useDeleteSetupItem, type SetupItemKind } from './useDeleteSetupItem';

export interface DeleteSetupModalProps {
  schoolId: string;
  kind: SetupItemKind;
  id: string;
  name: string;
  onClose: () => void;
  onDeleted?: () => void;
  body?: ReactNode;
  knownUses?: SetupUses;
  /** Another way to do it, offered when the item is still in use. */
  instead?: { hint: string; label: string; onSelect: () => void };
}

export function DeleteSetupModal({ schoolId, kind, id, name, onClose, onDeleted, body, knownUses, instead }: DeleteSetupModalProps) {
  const { t } = useTranslation('teachers');
  const toast = useToast();
  const del = useDeleteSetupItem();
  const known = knownUses && totalUses(knownUses) > 0 ? knownUses : null;
  const usedIn = del.usedIn ?? (known && totalUses(known));
  const uses = del.usedIn !== null ? del.uses : known;
  const blocked = usedIn !== null;
  const places = uses && kind !== 'grade' ? (Object.entries(uses) as [SetupUse, number][]).filter(([, n]) => n > 0) : [];

  async function confirm() {
    const outcome = await del.run(schoolId, kind, id);
    if (outcome === 'deleted') {
      toast.show(t('deleteGuard.deleted', { name }), 'success');
      onDeleted?.();
      onClose();
    }
  }

  return (
    <Modal
      open
      width={460}
      title={t('deleteGuard.title', { name })}
      onClose={onClose}
      busy={del.pending}
      footer={
        <>
          <Button onClick={onClose} disabled={del.pending}>{blocked ? t('deleteGuard.close') : t('deleteGuard.cancel')}</Button>
          {blocked && instead && (
            <Button variant="primary" onClick={instead.onSelect}>
              {instead.label}
            </Button>
          )}
          {!blocked && (
            <Button variant="dangerSolid" onClick={confirm} loading={del.pending} loadingLabel={t('busy.deleting', { ns: 'common' })}>
              {t('deleteGuard.confirm')}
            </Button>
          )}
        </>
      }
    >
      {blocked && places.length > 0 ? (
        <>
          <FormError>{t('deleteGuard.uses.lead')}</FormError>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft">
            {places.map(([use, n]) => (
              <li key={use}>{t(`deleteGuard.uses.${use}`, { count: n })}</li>
            ))}
          </ul>
        </>
      ) : blocked ? (
        <FormError>{t(`deleteGuard.inUse.${kind}`, { count: usedIn ?? 0 })}</FormError>
      ) : (
        <p className="text-sm text-ink-soft">{body ?? t(`deleteGuard.body.${kind}`)}</p>
      )}
      {blocked && instead && <p className="m-0 mt-3 text-sm text-ink-soft">{instead.hint}</p>}
      {del.failed && (
        <FormError className="mt-3">{t(del.suspended ? 'shell:suspended.writeBlocked' : 'deleteGuard.failed')}</FormError>
      )}
    </Modal>
  );
}
