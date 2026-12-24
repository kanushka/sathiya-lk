// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Kanushka Gayan
import { staffIdGaps, type MoveStaffIdsUpRes, type School, type Teacher } from '@sathiya/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../ui/Alert';
import { Button } from '../../ui/Button';
import { FormError } from '../../ui/FormError';
import { LoadingState } from '../../ui/LoadingState';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { toApiError } from '../../lib/callable';
import { transferError } from './accountErrors';
import * as api from './api';
import { StaffIdMoves } from './StaffIdMoves';
import { usePreview } from './usePreview';

const MAX_IDS = 8;

export interface StaffIdGapsProps {
  school: School;
  teachers: Teacher[];
  onOpen: () => void;
}

export function StaffIdGaps({ school, teachers, onOpen }: StaffIdGapsProps) {
  const { t } = useTranslation('teachers');
  const gaps = staffIdGaps(teachers, school.staffPrefix);
  if (gaps.length === 0) return null;
  const ids = gaps.slice(0, MAX_IDS).join(', ');
  const rest = gaps.length - MAX_IDS;
  return (
    <Alert tone="info" className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <div className="min-w-0">
        <p className="m-0">{t('staffIds.gaps', { count: gaps.length })}</p>
        <p className="m-0 mt-0.5 text-[13px] font-normal text-ink-muted">{rest > 0 ? t('staffIds.gapsMore', { ids, count: rest }) : ids}</p>
      </div>
      <Button size="sm" onClick={onOpen}>
        {t('staffIds.moveUp')}
      </Button>
    </Alert>
  );
}

export interface MoveStaffIdsModalProps {
  school: School;
  teachers: Teacher[];
  published: boolean;
  onClose: () => void;
}

export function MoveStaffIdsModal({ school, teachers, published, onClose }: MoveStaffIdsModalProps) {
  const { t } = useTranslation('teachers');
  const toast = useToast();
  const preview = usePreview<MoveStaffIdsUpRes>(school.id, () => api.checkStaffIdMoves(school.id));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const moves = preview.data?.staffIds ?? [];
  const gaps = staffIdGaps(teachers, school.staffPrefix).length;
  const error = preview.error ? transferError(preview.error, t) : saveError;

  async function confirm() {
    if (saving || preview.loading || !preview.data) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.moveStaffIdsUp(school.id, preview.data.checked);
      toast.show(t(published ? 'staffIds.movedPublish' : 'staffIds.moved'), 'success');
      onClose();
    } catch (err) {
      setSaveError(transferError(err, t));
      if (toApiError(err).code === 'stale') preview.reload();
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      width={520}
      title={t('staffIds.moveUp')}
      subtitle={gaps > 0 ? t('staffIds.toClose', { count: gaps }) : undefined}
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            {t('modal.cancel')}
          </Button>
          <Button variant="primary" onClick={() => void confirm()} disabled={preview.loading || !!preview.error || moves.length === 0} loading={saving} loadingLabel={t('busy.saving', { ns: 'common' })}>
            {t('staffIds.confirm', { count: moves.length })}
          </Button>
        </>
      }
    >
      <p className="m-0 mb-3.5 text-sm text-ink-soft">{t('staffIds.body')}</p>
      {!preview.data && preview.loading && <LoadingState />}
      {moves.length > 0 && <StaffIdMoves moves={moves} teachers={teachers} />}
      <Alert tone="info" className="mt-3.5">
        <p className="m-0 font-normal">{t(published ? 'staffIds.notePublish' : 'staffIds.note')}</p>
      </Alert>
      <FormError className="mt-3">{error}</FormError>
    </Modal>
  );
}
